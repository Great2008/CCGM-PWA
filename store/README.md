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
- Moderators use `/moderator` to search tickets and collection vouchers by entitlement code, holder, purchaser, order reference or product name.
- Verification is assignment-scoped in PostgreSQL. Collection vouchers support partial collection; event tickets can be admitted only once.
- Customers use `/account` to request a passwordless email sign-in link and view purchases associated with that verified email, including receipts, issued entitlement codes and QR codes.
- Add `https://store.ccgworld.org/account` to Supabase Auth's allowed redirect URLs. Keep the existing project Site URL unchanged if other CCG WORLD apps rely on it.
- The database remains the authority: client-side role checks only control presentation; RLS and restricted RPC functions enforce access.

## Inventory reservations

- A paid checkout reserves inventory immediately by decrementing the product's available quantity in the same database transaction that creates the order.
- A successful payment leaves that quantity deducted; it is not deducted a second time.
- Unpaid checkout reservations expire after 30 minutes. The next new checkout releases expired reservations before checking stock, then reserves its own quantities.
- Idempotent retries return the original order and do not reserve stock a second time.
- The recurring `store-expire-checkout-reservations` pg_cron job has been removed. There is no periodic reservation-cleanup query running against the database.
- Because cleanup is lazy, an expired reservation can remain reflected in the displayed stock until the next checkout invokes cleanup. The checkout transaction always performs the cleanup before validating stock.

## Current implementation stage

The public catalogue and listing-management dashboard are connected to Supabase. Secure checkout creates stock reservations and Paystack transactions. Paystack webhook and return-verification Edge Functions independently verify successful transactions before the database records payment, updates balances, creates receipts and issues event tickets, collection vouchers or digital entitlements.

Customer order access and assignment-scoped moderator verification are implemented. Transactional email delivery, balance-payment checkout and the full admin order-management interface remain in progress. Ticket and voucher QR codes are shown in customer accounts, and moderators can scan them using a supported mobile browser. Payment emails and live transactions require the relevant provider secrets and configuration; do not treat a redirect alone as proof of payment.

A GitHub Actions workflow at `.github/workflows/store-build.yml` runs the Vite production build for Store changes.

## Listing and entitlement rules

- Physical products: one collection voucher per order line by default, covering the full quantity.
- Voucher splitting is an optional purchase-time choice; each split voucher covers the quantity assigned to it. The split cannot be changed after purchase/collection begins.
- Event tickets: one individual ticket per purchased unit, generated automatically. No ticket-splitting choice is offered.
- Deposits and balance payments are recorded as separate payment entries against one order/receipt.
- Collection and redemption are distinct fulfilment states.
