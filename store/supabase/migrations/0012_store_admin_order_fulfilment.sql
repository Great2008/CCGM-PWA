-- Store administrators can update fulfilment status for fully paid orders.
-- Payment status remains immutable through this function; payment confirmation
-- is handled exclusively by the Paystack verification RPC.
create or replace function public.store_admin_update_order_fulfilment(
  p_order_id uuid,
  p_status text
) returns jsonb
language plpgsql
security definer
set search_path = public, store_private
as $$
declare
  updated_order public.store_orders;
begin
  if auth.uid() is null or not store_private.is_staff(array['super_admin','store_admin']) then
    raise exception 'Store administrator access required' using errcode = '42501';
  end if;
  if p_status not in ('pending','processing','partially_fulfilled','fulfilled','cancelled') then
    raise exception 'Invalid fulfilment status' using errcode = '22023';
  end if;
  update public.store_orders
     set fulfilment_status = p_status, updated_at = now()
   where id = p_order_id and payment_status = 'paid'
   returning * into updated_order;
  if not found then
    raise exception 'A fully paid order was not found' using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'id', updated_order.id,
    'order_reference', updated_order.order_reference,
    'fulfilment_status', updated_order.fulfilment_status
  );
end;
$$;

revoke all on function public.store_admin_update_order_fulfilment(uuid,text) from public, anon;
grant execute on function public.store_admin_update_order_fulfilment(uuid,text) to authenticated;
