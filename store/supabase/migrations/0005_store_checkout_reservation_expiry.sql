-- Release stock for unpaid checkout orders after their reservation window.
create or replace function store_private.expire_checkout_reservations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_item record;
  v_released integer := 0;
begin
  for v_order in
    select id
    from public.store_orders
    where payment_status = 'pending'
      and reservation_expires_at is not null
      and reservation_expires_at <= now()
    for update skip locked
  loop
    for v_item in
      select product_id, quantity
      from public.store_order_items
      where order_id = v_order.id
    loop
      update public.store_products
      set quantity_available = quantity_available + v_item.quantity,
          updated_at = now()
      where id = v_item.product_id
        and unlimited_stock = false
        and quantity_available is not null;
    end loop;

    update public.store_payments
    set status = 'failed'
    where order_id = v_order.id
      and status in ('initiated','pending');

    update public.store_orders
    set payment_status = 'cancelled',
        fulfilment_status = 'cancelled',
        updated_at = now()
    where id = v_order.id
      and payment_status = 'pending';

    v_released := v_released + 1;
  end loop;
  return v_released;
end;
$$;
revoke all on function store_private.expire_checkout_reservations() from public, anon, authenticated;
grant execute on function store_private.expire_checkout_reservations() to service_role;

-- Run cleanup every five minutes. This is idempotent if the migration is reapplied.
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id from cron.job where jobname = 'store-expire-checkout-reservations' limit 1;
  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;
  perform cron.schedule(
    'store-expire-checkout-reservations',
    '*/5 * * * *',
    'select store_private.expire_checkout_reservations();'
  );
end;
$$;
