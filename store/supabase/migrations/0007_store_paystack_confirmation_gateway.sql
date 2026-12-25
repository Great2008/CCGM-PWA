-- Public PostgREST gateway; only the service role may execute it.
create or replace function public.store_confirm_paystack_payment(
  p_reference text, p_amount_kobo bigint, p_currency text, p_gateway_payload jsonb
) returns jsonb language sql security invoker set search_path = ''
as $$
  select store_private.confirm_paystack_payment(p_reference,p_amount_kobo,p_currency,p_gateway_payload);
$$;
revoke all on function public.store_confirm_paystack_payment(text,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.store_confirm_paystack_payment(text,bigint,text,jsonb) to service_role;
