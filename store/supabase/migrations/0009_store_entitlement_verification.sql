-- Secure, assignment-scoped entitlement search and collection/admission actions.
create or replace function store_private.search_store_entitlements(p_query text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_query text := btrim(coalesce(p_query, ''));
  v_results jsonb;
begin
  if auth.uid() is null then raise exception 'Sign in is required'; end if;
  if length(v_query) < 2 then return '[]'::jsonb; end if;

  select coalesce(jsonb_agg(to_jsonb(matches)), '[]'::jsonb) into v_results
  from (
    select
      e.id, e.entitlement_number, e.entitlement_type, e.quantity_covered,
      e.remaining_quantity, e.status, e.holder_name, e.issued_at,
      o.order_reference, o.customer_name, o.customer_email,
      p.name as product_name, p.category as product_category
    from public.store_entitlements e
    join public.store_order_items oi on oi.id=e.order_item_id
    join public.store_orders o on o.id=oi.order_id
    join public.store_products p on p.id=oi.product_id
    where store_private.can_moderate_product(oi.product_id)
      and (
        e.entitlement_number ilike '%'||v_query||'%'
        or coalesce(e.holder_name,'') ilike '%'||v_query||'%'
        or o.customer_name ilike '%'||v_query||'%'
        or o.customer_email ilike '%'||v_query||'%'
        or o.order_reference ilike '%'||v_query||'%'
        or p.name ilike '%'||v_query||'%'
      )
    order by e.issued_at desc
    limit 30
  ) matches;

  return v_results;
end;
$$;

create or replace function store_private.process_store_entitlement(
  p_entitlement_id uuid,
  p_action text,
  p_quantity integer default 1,
  p_notes text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entitlement public.store_entitlements%rowtype;
  v_product_id uuid;
  v_order_reference text;
  v_product_name text;
  v_new_remaining integer;
  v_new_status text;
begin
  if auth.uid() is null then raise exception 'Sign in is required'; end if;
  if p_action is null or p_action not in ('lookup','collect','redeem') then raise exception 'Unsupported verification action'; end if;

  select oi.product_id,o.order_reference,p.name
    into v_product_id,v_order_reference,v_product_name
  from public.store_entitlements e
  join public.store_order_items oi on oi.id=e.order_item_id
  join public.store_orders o on o.id=oi.order_id
  join public.store_products p on p.id=oi.product_id
  where e.id=p_entitlement_id;

  if v_product_id is null or not store_private.can_moderate_product(v_product_id) then
    raise exception 'You are not assigned to verify this item';
  end if;

  select * into v_entitlement
  from public.store_entitlements
  where id=p_entitlement_id
  for update;

  if p_action='lookup' then
    insert into public.store_verification_logs(entitlement_id,moderator_id,action,notes)
    values(p_entitlement_id,auth.uid(),'lookup',nullif(btrim(p_notes),''));
    return jsonb_build_object('ok',true,'action','lookup','entitlement_number',v_entitlement.entitlement_number,
      'entitlement_type',v_entitlement.entitlement_type,'status',v_entitlement.status,
      'remaining_quantity',v_entitlement.remaining_quantity,'quantity_covered',v_entitlement.quantity_covered);
  end if;

  if v_entitlement.status not in ('valid','partially_collected') or v_entitlement.remaining_quantity<=0 then
    raise exception 'This ticket or voucher is no longer valid for collection';
  end if;

  if p_action='collect' then
    if v_entitlement.entitlement_type<>'collection_voucher' then
      raise exception 'Only collection vouchers can be marked collected';
    end if;
    if p_quantity is null or p_quantity<1 or p_quantity>v_entitlement.remaining_quantity then
      raise exception 'Enter a collection quantity within the remaining voucher balance';
    end if;
    v_new_remaining:=v_entitlement.remaining_quantity-p_quantity;
    v_new_status:=case when v_new_remaining=0 then 'collected' else 'partially_collected' end;
    update public.store_entitlements
      set remaining_quantity=v_new_remaining,status=v_new_status,
          redeemed_at=case when v_new_remaining=0 then now() else redeemed_at end,
          redeemed_by=auth.uid()
      where id=p_entitlement_id;
    insert into public.store_verification_logs(entitlement_id,moderator_id,action,quantity,notes)
      values(p_entitlement_id,auth.uid(),'collected',p_quantity,nullif(btrim(p_notes),''));
  else
    if v_entitlement.entitlement_type<>'event_ticket' then
      raise exception 'Only event tickets can be admitted with this action';
    end if;
    update public.store_entitlements
      set remaining_quantity=0,status='redeemed',redeemed_at=now(),redeemed_by=auth.uid()
      where id=p_entitlement_id;
    v_new_remaining:=0;
    v_new_status:='redeemed';
    insert into public.store_verification_logs(entitlement_id,moderator_id,action,quantity,notes)
      values(p_entitlement_id,auth.uid(),'redeemed',1,nullif(btrim(p_notes),''));
  end if;

  return jsonb_build_object('ok',true,'action',p_action,'entitlement_number',v_entitlement.entitlement_number,
    'status',v_new_status,'remaining_quantity',v_new_remaining,'quantity_covered',v_entitlement.quantity_covered,
    'order_reference',v_order_reference,'product_name',v_product_name);
end;
$$;

revoke all on function store_private.search_store_entitlements(text) from public,anon,authenticated;
revoke all on function store_private.process_store_entitlement(uuid,text,integer,text) from public,anon,authenticated;
grant execute on function store_private.search_store_entitlements(text) to authenticated;
grant execute on function store_private.process_store_entitlement(uuid,text,integer,text) to authenticated;

create or replace function public.store_search_entitlements(p_query text)
returns jsonb language sql security invoker set search_path = ''
as $$ select store_private.search_store_entitlements(p_query); $$;

create or replace function public.store_process_entitlement(
  p_entitlement_id uuid,p_action text,p_quantity integer default 1,p_notes text default null
) returns jsonb language sql security invoker set search_path = ''
as $$ select store_private.process_store_entitlement(p_entitlement_id,p_action,p_quantity,p_notes); $$;

revoke all on function public.store_search_entitlements(text) from public,anon;
revoke all on function public.store_process_entitlement(uuid,text,integer,text) from public,anon;
grant execute on function public.store_search_entitlements(text) to authenticated;
grant execute on function public.store_process_entitlement(uuid,text,integer,text) to authenticated;
