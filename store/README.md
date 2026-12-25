# CCG WORLD Store

A standalone React + Vite application in the CCGM PWA monorepo, intended for **https://store.ccgworld.org**.

## Architecture

- Independent Vite app and dependency manifest under `store/`.
- Separate Vercel project with the repository root directory set to `store`.
- Supabase connection uses the existing CCG WORLD project's URL and anon key through environment variables.
- Store-specific database migrations live under `store/supabase/migrations/`.
- The main CCG WORLD application is not modified by this app.

## Local development

```bash
cd store
cp .env.example .env.local
npm install
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local`.

## Build

```bash
npm run build
npm run preview
```

## Store management

- Open `/admin` to access the Store management dashboard.
- Sign in with an existing CCG WORLD account; no duplicate Store account is needed.
- Existing active `admin` and `super_admin` profile roles are recognized by database authorization.
- Additional Store administrators and moderators are managed through `store_staff`; moderator assignments remain separately scoped.
- Administrators can create, edit, publish, archive and feature listings, set prices and inventory, and configure presale deposits and product fulfilment options.
- Moderators can sign in to their assigned workspace but cannot create or edit catalogue listings.
- The database remains the authority: client-side role checks only control presentation; RLS enforces access.

## Current implementation stage

The public catalogue reads published products from Supabase. The admin dashboard now authenticates against the existing CCG WORLD Supabase Auth project and provides database-backed product listing management.

Checkout, Paystack verification, presale/deposit accounting, purchase-time voucher splitting, event ticket issuance, email delivery, moderator QR scanning and fulfilment processing are the next commerce implementation stages. These actions must be performed by trusted server-side functions after validating prices, stock, payment signatures and idempotency.

## Listing and entitlement rules

- Physical products: one collection voucher per order line by default, covering the full quantity.
- Voucher splitting is an optional purchase-time choice; each split voucher covers the quantity assigned to it. The split cannot be changed after purchase/collection begins.
- Event tickets: one individual ticket per purchased unit, generated automatically. No ticket-splitting choice is offered.
- Deposits and balance payments are recorded as separate payment entries against one order/receipt.
- Collection and redemption are distinct fulfilment states.
