-- Verify and apply Paystack payments atomically. The webhook performs HMAC
-- verification and calls Paystack's verify endpoint before invoking this RPC.
create or replace function store_private.confirm_paystack_payment(
  p_reference text, p_amount_kobo bigint, p_currency text, p_gateway_payload jsonb
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_payment public.store_payments%rowtype;
  v_order public.store_orders%rowtype;
  v_item record;
  v_code text;
  v_receipt text;
  v_attendee text;
  v_idx integer;
  v_total_paid numeric(12,2);
  v_balance numeric(12,2);
  v_created integer := 0;
begin
  if p_reference is null or length(p_reference)<8 or p_amount_kobo<=0 or upper(coalesce(p_currency,''))<>'NGN' then
    raise exception 'Invalid verified payment details';
  end if;
  select * into v_payment from public.store_payments
    where payment_reference=p_reference or provider_reference=p_reference for update;
  if not found then raise exception 'Payment reference not found'; end if;
  select * into v_order from public.store_orders where id=v_payment.order_id for update;
  if not found then raise exception 'Order not found'; end if;
  if round(v_payment.amount*100)::bigint<>p_amount_kobo or v_payment.currency<>upper(p_currency) then
    raise exception 'Verified payment amount or currency does not match the order';
  end if;
  if v_payment.status='success' then
    return jsonb_build_object('ok',true,'already_processed',true,'order_id',v_order.id,
      'order_reference',v_order.order_reference,'payment_status',v_order.payment_status);
  end if;
  if v_order.payment_status='cancelled' or
    (v_order.reservation_expires_at is not null and v_order.reservation_expires_at<=now()) then
    raise exception 'This order reservation has expired; payment requires manual reconciliation';
  end if;

  update public.store_payments set status='success',verified_at=now(),
    provider_reference=coalesce(provider_reference,p_reference),
    provider_payload=coalesce(provider_payload,'{}'::jsonb)||jsonb_build_object('verified_transaction',p_gateway_payload)
    where id=v_payment.id;
  v_total_paid:=v_order.amount_paid+v_payment.amount;
  v_balance:=greatest(v_order.total_amount-v_total_paid,0);
  update public.store_orders set amount_paid=v_total_paid,balance_due=v_balance,
    payment_status=case when v_balance=0 then 'paid'
      when v_payment.payment_kind='deposit' then 'deposit_paid' else 'partially_paid' end,
    reservation_expires_at=null,
    fulfilment_status=case when v_balance=0 then 'processing' else fulfilment_status end,
    updated_at=now()
    where id=v_order.id;

  v_receipt:='CCG-RCP-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  insert into public.store_receipts(order_id,receipt_number,receipt_data)
  values(v_order.id,v_receipt,jsonb_build_object(
    'order_reference',v_order.order_reference,'customer_name',v_order.customer_name,
    'customer_email',v_order.customer_email,'currency',v_order.currency,
    'order_total',v_order.total_amount,'amount_paid',v_total_paid,'balance_due',v_balance,
    'payment_reference',p_reference,'payment_amount',v_payment.amount,'payment_kind',v_payment.payment_kind
  ))
  on conflict(order_id) do update set receipt_data=excluded.receipt_data,issued_at=now();
  select receipt_number into v_receipt from public.store_receipts where order_id=v_order.id;

  if v_balance=0 then
    for v_item in
      select oi.*,p.category,p.destination_url from public.store_order_items oi
      join public.store_products p on p.id=oi.product_id where oi.order_id=v_order.id
    loop
      if v_item.category='events' then
        for v_idx in 0..(v_item.quantity-1) loop
          v_code:='TKT-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,16));
          v_attendee:=nullif(btrim(v_item.attendee_names->>v_idx),'');
          insert into public.store_entitlements(order_item_id,entitlement_number,entitlement_type,
            quantity_covered,holder_name,holder_email,status,remaining_quantity,qr_token_hash,metadata)
          values(v_item.id,v_code,'event_ticket',1,coalesce(v_attendee,v_order.customer_name),
            v_order.customer_email,'valid',1,encode(extensions.digest(v_code,'sha256'),'hex'),
            jsonb_build_object('order_reference',v_order.order_reference,'ticket_index',v_idx+1));
          v_created:=v_created+1;
        end loop;
      elsif v_item.fulfilment_method='collection' then
        foreach v_idx in array v_item.entitlement_split loop
          v_code:='COL-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,16));
          insert into public.store_entitlements(order_item_id,entitlement_number,entitlement_type,
            quantity_covered,holder_name,holder_email,status,remaining_quantity,qr_token_hash,metadata)
          values(v_item.id,v_code,'collection_voucher',v_idx,v_order.customer_name,
            v_order.customer_email,'valid',v_idx,encode(extensions.digest(v_code,'sha256'),'hex'),
            jsonb_build_object('order_reference',v_order.order_reference));
          v_created:=v_created+1;
        end loop;
      elsif v_item.fulfilment_method='digital' then
        v_code:='DIG-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,16));
        insert into public.store_entitlements(order_item_id,entitlement_number,entitlement_type,
          quantity_covered,holder_name,holder_email,status,remaining_quantity,qr_token_hash,metadata)
        values(v_item.id,v_code,'digital_access',v_item.quantity,v_order.customer_name,
          v_order.customer_email,'valid',v_item.quantity,encode(extensions.digest(v_code,'sha256'),'hex'),
          jsonb_build_object('order_reference',v_order.order_reference,'destination_url',v_item.destination_url));
        v_created:=v_created+1;
      end if;
    end loop;
  end if;

  return jsonb_build_object('ok',true,'already_processed',false,'order_id',v_order.id,
    'order_reference',v_order.order_reference,'payment_status',case when v_balance=0 then 'paid' else 'deposit_paid' end,
    'receipt_number',v_receipt,'entitlements_created',v_created,'balance_due',v_balance);
end;
$$;
revoke all on function store_private.confirm_paystack_payment(text,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function store_private.confirm_paystack_payment(text,bigint,text,jsonb) to service_role;
