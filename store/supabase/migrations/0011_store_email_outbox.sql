-- Server-only transactional email outbox for Store receipts and event tickets.
-- Only service_role can read or mutate delivery state.
create table if not exists public.store_email_outbox (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.store_orders(id) on delete cascade,
  email_type text not null check (email_type in ('purchase_confirmation','event_tickets')),
  recipient_email text not null,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed')),
  provider_message_id text,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  unique(order_id,email_type)
);
create index if not exists store_email_outbox_pending_idx
  on public.store_email_outbox(status,created_at)
  where status in ('pending','failed');
alter table public.store_email_outbox enable row level security;
revoke all on public.store_email_outbox from public,anon,authenticated;
grant all on public.store_email_outbox to service_role;
