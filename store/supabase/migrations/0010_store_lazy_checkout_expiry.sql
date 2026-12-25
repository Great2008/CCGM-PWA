-- Replace the five-minute inventory cleanup schedule with checkout-triggered cleanup.
-- Expired unpaid reservations are released inside the next checkout transaction.
create index if not exists store_orders_pending_reservation_expiry_idx
  on public.store_orders (reservation_expires_at)
  where payment_status = 'pending' and reservation_expires_at is not null;

do $$
declare
  v_job_id bigint;
begin
  if to_regclass('cron.job') is not null then
    select jobid into v_job_id
    from cron.job
    where jobname = 'store-expire-checkout-reservations'
    limit 1;
    if v_job_id is not null then
      perform cron.unschedule(v_job_id);
    end if;
  end if;
end;
$$;

create or replace function store_private.create_checkout_order(p_payload jsonb, p_idempotency_key text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_customer jsonb := coalesce(p_payload->'customer', '{}'::jsonb);
  v_items jsonb := p_payload->'items';
  v_item jsonb;
  v_product public.store_products%rowtype;
  v_order_id uuid;
  v_order_reference text;
  v_payment_reference text;
  v_payment_id uuid;
  v_name text;
  v_email text;
  v_phone text;
  v_subtotal numeric(12,2) := 0;
  v_due numeric(12,2) := 0;
  v_line_total numeric(12,2);
  v_line_due numeric(12,2);
  v_qty integer;
  v_fulfilment text;
  v_address jsonb;
  v_split integer[];
  v_attendees jsonb;
  v_has_deposit boolean := false;
  v_existing jsonb;
begin
  if p_idempotency_key is null or length(p_idempotency_key) < 16 or length(p_idempotency_key) > 128 then
    raise exception 'A valid checkout idempotency key is required';
  end if;

  -- Idempotent retries return their original order/payment without touching stock.
  select jsonb_build_object('order_id',o.id,'order_reference',o.order_reference,'payment_id',pay.id,
    'payment_reference',pay.payment_reference,'amount',pay.amount,'currency',pay.currency,
    'authorization_url',pay.provider_payload->>'authorization_url')
  into v_existing
  from public.store_orders o
  join public.store_payments pay on pay.order_id=o.id
  where o.idempotency_key=p_idempotency_key
  order by pay.created_at desc
  limit 1;
  if v_existing is not null then return v_existing; end if;

  -- Release expired unpaid reservations before validating available stock.
  -- This runs in the same transaction as the new checkout and has no scheduled polling.
  perform store_private.expire_checkout_reservations();

  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items)<1 or jsonb_array_length(v_items)>20 then
    raise exception 'Your basket is empty or contains too many different items';
  end if;
  v_name:=nullif(btrim(v_customer->>'name'),'');
  v_email:=lower(nullif(btrim(v_customer->>'email'),''));
  v_phone:=nullif(btrim(v_customer->>'phone'),'');
  if v_name is null or v_email is null or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Enter a valid customer name and email address';
  end if;
  if exists(select 1 from jsonb_array_elements(v_items) x group by x->>'product_id' having count(*)>1) then
    raise exception 'A product can only appear once in the basket';
  end if;

  -- Reserve stock while holding product row locks in a stable order.
  for v_item in select value from jsonb_array_elements(v_items) order by value->>'product_id' loop
    if coalesce(v_item->>'product_id','') !~* '^[0-9a-f-]{36}$' then raise exception 'Invalid product in basket'; end if;
    v_qty:=(v_item->>'quantity')::integer;
    if v_qty<1 or v_qty>100 then raise exception 'Invalid item quantity'; end if;
    select * into v_product from public.store_products where id=(v_item->>'product_id')::uuid for update;
    if not found or v_product.status<>'published' or not v_product.payment_required then
      raise exception 'One of the selected items is no longer available for purchase';
    end if;
    if v_product.max_per_order is not null and v_qty>v_product.max_per_order then
      raise exception 'The quantity exceeds the order limit for %',v_product.name;
    end if;
    if v_product.sales_mode='presale' and (
      (v_product.presale_opens_at is not null and now()<v_product.presale_opens_at) or
      (v_product.presale_closes_at is not null and now()>v_product.presale_closes_at)) then
      raise exception 'Presale is not currently open for %',v_product.name;
    end if;
    if not v_product.unlimited_stock and v_product.quantity_available is not null then
      if v_product.quantity_available<v_qty then raise exception 'There is not enough stock available for %',v_product.name; end if;
      update public.store_products set quantity_available=quantity_available-v_qty,updated_at=now() where id=v_product.id;
    end if;
    v_line_total:=v_product.price*v_qty;
    v_subtotal:=v_subtotal+v_line_total;
    if v_product.deposit_mode='fixed' and v_product.deposit_value is not null then
      v_line_due:=least(v_product.price,v_product.deposit_value)*v_qty; v_has_deposit:=true;
    elsif v_product.deposit_mode='percentage' and v_product.deposit_value is not null then
      v_line_due:=round(v_product.price*v_product.deposit_value/100,2)*v_qty; v_has_deposit:=true;
    else v_line_due:=v_line_total; end if;
    v_due:=v_due+v_line_due;
  end loop;
  if v_due<=0 then raise exception 'The payment amount must be greater than zero'; end if;

  v_address:=coalesce(p_payload->'delivery_address','null'::jsonb);
  v_order_reference:='CCG-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  v_order_id:=gen_random_uuid();
  v_payment_reference:='CCG-PAY-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,20));
  insert into public.store_orders(id,order_reference,customer_name,customer_email,customer_phone,
    subtotal,delivery_fee,total_amount,amount_paid,balance_due,payment_status,fulfilment_status,
    delivery_address,notes,idempotency_key,reservation_expires_at)
  values(v_order_id,v_order_reference,v_name,v_email,v_phone,v_subtotal,0,v_subtotal,0,v_subtotal,
    'pending','pending',v_address,nullif(p_payload->>'notes',''),p_idempotency_key,now()+interval '30 minutes');

  for v_item in select value from jsonb_array_elements(v_items) order by value->>'product_id' loop
    select * into v_product from public.store_products where id=(v_item->>'product_id')::uuid;
    v_qty:=(v_item->>'quantity')::integer;
    v_line_total:=v_product.price*v_qty;
    v_fulfilment:=coalesce(nullif(v_item->>'fulfilment_method',''),case
      when v_product.category='events' then 'event_admission'
      when v_product.category in ('apps','resources') then 'digital' else 'collection' end);
    if v_product.category='publications' and not(v_fulfilment=any(v_product.fulfilment_options)) then
      raise exception 'Invalid fulfilment method for %',v_product.name;
    end if;
    if v_product.category='events' and v_fulfilment<>'event_admission' then raise exception 'Invalid event fulfilment method'; end if;
    if v_product.category in ('apps','resources') and v_fulfilment<>'digital' then raise exception 'Invalid digital fulfilment method'; end if;
    select coalesce(array_agg(x::integer),'{}'::integer[]) into v_split
      from jsonb_array_elements_text(coalesce(v_item->'voucher_split','[]'::jsonb)) x;
    if v_fulfilment='collection' then
      if cardinality(v_split)=0 then v_split:=array[v_qty]; end if;
      if exists(select 1 from unnest(v_split) n where n<1) or
        (select coalesce(sum(n),0) from unnest(v_split) n)<>v_qty then
        raise exception 'Collection voucher quantities must add up to the purchased quantity';
      end if;
    else v_split:='{}'::integer[]; end if;
    v_attendees:=coalesce(v_item->'attendee_names','[]'::jsonb);
    if jsonb_typeof(v_attendees)<>'array' then raise exception 'Invalid attendee names'; end if;
    if v_product.category='events' and jsonb_array_length(v_attendees)>v_qty then
      raise exception 'There are more attendee names than tickets'; end if;
    insert into public.store_order_items(order_id,product_id,item_name_snapshot,unit_price,quantity,
      line_total,entitlement_split,fulfilment_method,delivery_address,attendee_names,item_notes)
    values(v_order_id,v_product.id,v_product.name,v_product.price,v_qty,v_line_total,v_split,v_fulfilment,
      case when v_fulfilment='delivery' then v_address else null end,v_attendees,nullif(v_item->>'notes',''));
  end loop;

  insert into public.store_payments(order_id,payment_reference,amount,currency,payment_kind,status)
  values(v_order_id,v_payment_reference,v_due,'NGN',
    case when v_has_deposit and v_due<v_subtotal then 'deposit' else 'full' end,'initiated')
  returning id into v_payment_id;
  return jsonb_build_object('order_id',v_order_id,'order_reference',v_order_reference,
    'payment_id',v_payment_id,'payment_reference',v_payment_reference,'amount',v_due,
    'currency','NGN','reservation_expires_at',now()+interval '30 minutes');
end;
$$;

revoke all on function store_private.create_checkout_order(jsonb,text) from public,anon,authenticated;
grant usage on schema store_private to service_role;
grant execute on function store_private.create_checkout_order(jsonb,text) to service_role;
