-- CCG WORLD Store foundation
-- Apply to the existing CCG WORLD Supabase project after reviewing the migration.
create extension if not exists pgcrypto;

create table if not exists public.store_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.store_products (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('apps','publications','events','resources')),
  listing_type text not null check (listing_type in ('app','physical','digital','event')),
  name text not null,
  slug text not null unique,
  image_url text,
  description text,
  short_description text,
  status text not null default 'draft' check (status in ('draft','published','archived','sold_out')),
  is_featured boolean not null default false,
  payment_required boolean not null default false,
  price numeric(12,2) not null default 0 check (price >= 0),
  sales_mode text not null default 'regular' check (sales_mode in ('regular','presale')),
  presale_opens_at timestamptz,
  presale_closes_at timestamptz,
  available_from timestamptz,
  quantity_available integer check (quantity_available is null or quantity_available >= 0),
  unlimited_stock boolean not null default false,
  max_per_order integer check (max_per_order is null or max_per_order > 0),
  deposit_mode text check (deposit_mode in ('fixed','percentage')),
  deposit_value numeric(12,2) check (deposit_value is null or deposit_value > 0),
  fulfilment_options text[] not null default '{}',
  destination_url text,
  platform text,
  event_starts_at timestamptz,
  event_ends_at timestamptz,
  venue text,
  attendee_names_allowed boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint store_product_payment_price check (payment_required or price = 0),
  constraint store_deposit_requires_payment check (deposit_mode is null or payment_required)
);

create table if not exists public.store_product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.store_products(id) on delete cascade,
  name text not null,
  price numeric(12,2) not null default 0 check (price >= 0),
  quantity_available integer check (quantity_available is null or quantity_available >= 0),
  unlimited_stock boolean not null default false,
  max_per_order integer check (max_per_order is null or max_per_order > 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.store_staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('super_admin','store_admin','moderator')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.store_moderator_assignments (
  id uuid primary key default gen_random_uuid(),
  moderator_id uuid not null references public.store_staff(user_id) on delete cascade,
  scope_type text not null check (scope_type in ('all','product','event')),
  product_id uuid references public.store_products(id) on delete cascade,
  collection_point text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint store_assignment_scope check (
    (scope_type = 'all' and product_id is null) or
    (scope_type in ('product','event') and product_id is not null)
  )
);

create table if not exists public.store_orders (
  id uuid primary key default gen_random_uuid(),
  order_reference text not null unique,
  customer_id uuid references auth.users(id) on delete set null,
  customer_name text not null,
  customer_email text not null,
  customer_phone text,
  currency text not null default 'NGN',
  subtotal numeric(12,2) not null default 0 check (subtotal >= 0),
  delivery_fee numeric(12,2) not null default 0 check (delivery_fee >= 0),
  total_amount numeric(12,2) not null default 0 check (total_amount >= 0),
  amount_paid numeric(12,2) not null default 0 check (amount_paid >= 0),
  balance_due numeric(12,2) not null default 0 check (balance_due >= 0),
  payment_status text not null default 'pending' check (payment_status in ('pending','deposit_paid','partially_paid','paid','refunded','cancelled')),
  fulfilment_method text check (fulfilment_method in ('collection','delivery','digital','event_admission')),
  fulfilment_status text not null default 'pending' check (fulfilment_status in ('pending','processing','partially_fulfilled','fulfilled','cancelled')),
  delivery_address jsonb,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.store_order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.store_orders(id) on delete cascade,
  product_id uuid not null references public.store_products(id),
  variant_id uuid references public.store_product_variants(id),
  item_name_snapshot text not null,
  unit_price numeric(12,2) not null check (unit_price >= 0),
  quantity integer not null check (quantity > 0),
  line_total numeric(12,2) not null check (line_total >= 0),
  entitlement_split integer[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.store_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.store_orders(id) on delete restrict,
  payment_reference text not null unique,
  provider text not null default 'paystack',
  provider_reference text unique,
  amount numeric(12,2) not null check (amount > 0),
  currency text not null default 'NGN',
  payment_kind text not null check (payment_kind in ('full','deposit','balance','delivery_fee','refund')),
  status text not null default 'initiated' check (status in ('initiated','pending','success','failed','reversed')),
  verified_at timestamptz,
  provider_payload jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.store_receipts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.store_orders(id) on delete restrict,
  receipt_number text not null unique,
  issued_at timestamptz not null default now(),
  receipt_data jsonb not null default '{}'::jsonb
);

create table if not exists public.store_entitlements (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.store_order_items(id) on delete restrict,
  entitlement_number text not null unique,
  entitlement_type text not null check (entitlement_type in ('event_ticket','collection_voucher','digital_access')),
  quantity_covered integer not null default 1 check (quantity_covered > 0),
  holder_name text,
  holder_email text,
  status text not null default 'valid' check (status in ('payment_pending','valid','partially_collected','collected','redeemed','cancelled','refunded')),
  remaining_quantity integer not null check (remaining_quantity >= 0),
  qr_token_hash text not null unique,
  issued_at timestamptz not null default now(),
  redeemed_at timestamptz,
  redeemed_by uuid references auth.users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  constraint entitlement_remaining_lte check (remaining_quantity <= quantity_covered)
);

create table if not exists public.store_fulfilments (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null references public.store_order_items(id) on delete restrict,
  entitlement_id uuid references public.store_entitlements(id) on delete restrict,
  fulfilment_type text not null check (fulfilment_type in ('collection','delivery','event_admission','digital')),
  quantity integer not null default 1 check (quantity > 0),
  status text not null default 'pending' check (status in ('pending','collected','delivered','redeemed','cancelled')),
  collection_point text,
  tracking_reference text,
  completed_by uuid references auth.users(id) on delete set null,
  completed_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.store_verification_logs (
  id uuid primary key default gen_random_uuid(),
  entitlement_id uuid references public.store_entitlements(id) on delete set null,
  moderator_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('lookup','verified','collected','redeemed','delivery_confirmed','reversed')),
  quantity integer,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.store_inventory_logs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.store_products(id) on delete cascade,
  variant_id uuid references public.store_product_variants(id) on delete cascade,
  change_amount integer not null,
  reason text not null,
  reference_id uuid,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists store_products_public_idx on public.store_products(status, category, created_at desc);
create index if not exists store_orders_email_idx on public.store_orders(lower(customer_email), created_at desc);
create index if not exists store_orders_customer_idx on public.store_orders(customer_id, created_at desc);
create index if not exists store_order_items_order_idx on public.store_order_items(order_id);
create index if not exists store_payments_order_idx on public.store_payments(order_id, created_at desc);
create index if not exists store_entitlements_order_item_idx on public.store_entitlements(order_item_id);
create index if not exists store_entitlements_status_idx on public.store_entitlements(status);
create index if not exists store_moderator_assignments_user_idx on public.store_moderator_assignments(moderator_id);

create schema if not exists store_private;
revoke all on schema store_private from public, anon;
grant usage on schema store_private to authenticated;

create or replace function store_private.is_staff(allowed_roles text[] default array['super_admin','store_admin'])
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.store_staff s
    where s.user_id = auth.uid() and s.is_active and s.role = any(allowed_roles)
  );
$$;

create or replace function store_private.can_moderate_product(target_product uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    store_private.is_staff(array['super_admin','store_admin']) or exists (
      select 1
      from public.store_staff s
      join public.store_moderator_assignments a on a.moderator_id = s.user_id
      where s.user_id = auth.uid()
        and s.is_active and s.role = 'moderator'
        and (a.scope_type = 'all' or a.product_id = target_product)
    )
  );
$$;

create or replace function store_private.can_access_order(target_order uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select auth.uid() is not null and (
    store_private.is_staff() or exists (
      select 1 from public.store_order_items oi
      where oi.order_id = target_order
        and store_private.can_moderate_product(oi.product_id)
    )
  );
$$;

revoke all on function store_private.is_staff(text[]) from public, anon;
revoke all on function store_private.can_moderate_product(uuid) from public, anon;
revoke all on function store_private.can_access_order(uuid) from public, anon;
grant execute on function store_private.is_staff(text[]) to authenticated;
grant execute on function store_private.can_moderate_product(uuid) to authenticated;
grant execute on function store_private.can_access_order(uuid) to authenticated;

alter table public.store_categories enable row level security;
alter table public.store_products enable row level security;
alter table public.store_product_variants enable row level security;
alter table public.store_staff enable row level security;
alter table public.store_moderator_assignments enable row level security;
alter table public.store_orders enable row level security;
alter table public.store_order_items enable row level security;
alter table public.store_payments enable row level security;
alter table public.store_receipts enable row level security;
alter table public.store_entitlements enable row level security;
alter table public.store_fulfilments enable row level security;
alter table public.store_verification_logs enable row level security;
alter table public.store_inventory_logs enable row level security;

create policy "Public reads active categories" on public.store_categories for select to anon, authenticated using (is_active);
create policy "Staff manages categories" on public.store_categories for all to authenticated using (store_private.is_staff()) with check (store_private.is_staff());
create policy "Public reads published products" on public.store_products for select to anon, authenticated using (status = 'published');
create policy "Staff manages products" on public.store_products for all to authenticated using (store_private.is_staff()) with check (store_private.is_staff());
create policy "Public reads active variants" on public.store_product_variants for select to anon, authenticated using (is_active and exists (select 1 from public.store_products p where p.id = product_id and p.status = 'published'));
create policy "Staff manages variants" on public.store_product_variants for all to authenticated using (store_private.is_staff()) with check (store_private.is_staff());
create policy "Staff reads staff roster" on public.store_staff for select to authenticated using (user_id = auth.uid() or store_private.is_staff());
create policy "Super admins manage staff" on public.store_staff for all to authenticated using (store_private.is_staff(array['super_admin'])) with check (store_private.is_staff(array['super_admin']));
create policy "Staff manages assignments" on public.store_moderator_assignments for all to authenticated using (store_private.is_staff()) with check (store_private.is_staff());
create policy "Customers read own orders" on public.store_orders for select to authenticated using (customer_id = auth.uid());
create policy "Staff and assigned moderators read orders" on public.store_orders for select to authenticated using (store_private.can_access_order(id));
create policy "Staff reads order items" on public.store_order_items for select to authenticated using (
  store_private.is_staff() or exists (select 1 from public.store_orders o where o.id = order_id and o.customer_id = auth.uid())
  or store_private.can_moderate_product(product_id)
);
create policy "Customers read own payments" on public.store_payments for select to authenticated using (exists (select 1 from public.store_orders o where o.id = order_id and o.customer_id = auth.uid()));
create policy "Staff reads payments" on public.store_payments for select to authenticated using (store_private.is_staff());
create policy "Customers read own receipts" on public.store_receipts for select to authenticated using (exists (select 1 from public.store_orders o where o.id = order_id and o.customer_id = auth.uid()));
create policy "Staff reads receipts" on public.store_receipts for select to authenticated using (store_private.is_staff());
create policy "Customers read own entitlements" on public.store_entitlements for select to authenticated using (
  exists (select 1 from public.store_order_items oi join public.store_orders o on o.id = oi.order_id where oi.id = order_item_id and o.customer_id = auth.uid())
);
create policy "Staff and assigned moderators read entitlements" on public.store_entitlements for select to authenticated using (
  store_private.is_staff() or exists (
    select 1 from public.store_order_items oi
    where oi.id = order_item_id and store_private.can_moderate_product(oi.product_id)
  )
);
create policy "Staff and assigned moderators read fulfilments" on public.store_fulfilments for select to authenticated using (
  store_private.is_staff() or exists (
    select 1 from public.store_order_items oi
    where oi.id = order_item_id and store_private.can_moderate_product(oi.product_id)
  )
);
create policy "Staff and assigned moderators read verification logs" on public.store_verification_logs for select to authenticated using (
  store_private.is_staff() or (moderator_id = auth.uid())
);
create policy "Staff reads inventory logs" on public.store_inventory_logs for select to authenticated using (store_private.is_staff());

-- No client-side INSERT/UPDATE/DELETE policies are intentionally granted for
-- orders, payments, receipts, entitlements, fulfilments or inventory.
-- Trusted Edge Functions using the service role must perform these operations
-- after validating prices, stock, Paystack signatures and idempotency keys.
