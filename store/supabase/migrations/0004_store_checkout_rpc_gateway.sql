-- Expose a narrowly scoped PostgREST entry point for the private checkout RPC.
create or replace function public.store_create_checkout_order(p_payload jsonb, p_idempotency_key text)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select store_private.create_checkout_order(p_payload, p_idempotency_key);
$$;
revoke all on function public.store_create_checkout_order(jsonb,text) from public, anon, authenticated;
grant execute on function public.store_create_checkout_order(jsonb,text) to service_role;
