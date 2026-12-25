-- Let verified email-link customers claim their own guest checkout orders.
-- The email address comes from the authenticated JWT; clients cannot choose an arbitrary email.
create or replace function store_private.claim_customer_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_email text := lower(btrim(coalesce(auth.jwt() ->> 'email', '')));
  v_claimed integer := 0;
begin
  if v_user_id is null or v_email = '' then
    raise exception 'An authenticated email account is required';
  end if;

  update public.store_orders
  set customer_id = v_user_id, updated_at = now()
  where lower(customer_email) = v_email
    and (customer_id is null or customer_id = v_user_id);

  get diagnostics v_claimed = row_count;
  return v_claimed;
end;
$$;

revoke all on function store_private.claim_customer_orders() from public, anon, authenticated;
grant execute on function store_private.claim_customer_orders() to authenticated;

create or replace function public.store_claim_customer_orders()
returns integer
language sql
security invoker
set search_path = ''
as $$
  select store_private.claim_customer_orders();
$$;

revoke all on function public.store_claim_customer_orders() from public, anon;
grant execute on function public.store_claim_customer_orders() to authenticated;
