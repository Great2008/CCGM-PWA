-- Reuse the established CCG WORLD profile roles for Store administration.
-- Existing admin/super_admin users do not need duplicate Store accounts.
create or replace function store_private.is_staff(allowed_roles text[] default array['super_admin','store_admin'])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and coalesce(p.suspended, false) = false
        and (
          (p.role = 'super_admin' and 'super_admin' = any(allowed_roles))
          or (p.role = 'admin' and 'store_admin' = any(allowed_roles))
        )
    )
    or exists (
      select 1
      from public.store_staff s
      where s.user_id = auth.uid()
        and s.is_active
        and s.role = any(allowed_roles)
    )
  );
$$;

revoke all on function store_private.is_staff(text[]) from public, anon;
grant execute on function store_private.is_staff(text[]) to authenticated;
