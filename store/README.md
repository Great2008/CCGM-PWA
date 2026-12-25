# CCG WORLD Store

A standalone React + Vite application in the CCGM PWA monorepo, intended for **https://store.ccgworld.org**.

## Architecture

- Independent Vite app and dependency manifest under `store/`.
- Separate Vercel project with the repository root directory set to `store`.
- Supabase connection uses the existing CCG WORLD project's URL and anon key in the browser; privileged database and Paystack operations run through one server-only Vercel API Function at `/api/store`.
- Store-specific database migrations live under `store/supabase/migrations/`.
- The main CCG WORLD application is not modified by this app.

## Local development

```bash
cd store
cp .env.example .env.local
npm install
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` for the browser app. For local server-side API testing, also set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `PAYSTACK_SECRET_KEY` in a server-only environment; never prefix these secrets with `VITE_` or expose them to client code.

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
- Moderators use `/moderator` to search tickets and collection vouchers by entitlement code, holder, purchaser, order reference or product name. Super administrators can add or remove moderator access from `/admin` using an existing CCG WORLD account email and assign either global or product/event-specific scope.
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

The public catalogue and listing-management dashboard are connected to Supabase. Checkout initiation, Paystack return verification and the Paystack webhook are consolidated into one Vercel Node.js API Function at `/api/store` (`?action=checkout`, `?action=verify`, and `?action=webhook`). The function uses server-only Supabase service-role and Paystack secrets, independently verifies successful transactions, and delegates atomic payment confirmation, balance updates, receipts and entitlement issuance to restricted PostgreSQL RPCs. The previous Supabase Edge Functions remain deployed as a rollback path until the Vercel endpoint and webhook have been configured and tested.

Customer order access and assignment-scoped moderator verification are implemented. The `/admin` Orders & events workspace lists orders, customer details, payment totals, receipts and line items; administrators can update fulfilment status only after full payment. The Moderators workspace supports assigning existing CCG WORLD accounts to all products/events or a selected product/event, and removing moderator access. After a payment is confirmed, the Vercel payment API sends one email containing each event ticket, attendee name, unique ticket code and an inline QR image. Delivery is tracked in the server-only `store_email_outbox` table so webhook and return-verification retries do not send duplicate ticket emails. Ticket and voucher QR codes also remain available in customer accounts, and moderators can scan them using a supported mobile browser. Balance-payment checkout and automated delivery-fee calculation remain in progress.

Configure these server-side environment variables in the `ccg-world-store` Vercel project for Production: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PAYSTACK_SECRET_KEY`, `RESEND_API_KEY`, and `RESEND_FROM_EMAIL` (a sender address on a verified Resend domain). Optionally set `RESEND_FROM_NAME`. Keep all of these server-only; never prefix them with `VITE_`. Keep the existing `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for the browser. After deploying the API, set the Paystack dashboard webhook URL to `https://store.ccgworld.org/api/store?action=webhook`. Do not remove the old Supabase Edge Function secrets or functions until successful test-mode checkout, return verification and webhook delivery have all been confirmed.

A GitHub Actions workflow at `.github/workflows/store-build.yml` checks the Vercel API JavaScript syntax and runs the Vite production build for Store changes.

## Listing and entitlement rules

- Physical products: one collection voucher per order line by default, covering the full quantity.
- Voucher splitting is an optional purchase-time choice; each split voucher covers the quantity assigned to it. The split cannot be changed after purchase/collection begins.
- Event tickets: one individual ticket per purchased unit, generated automatically. No ticket-splitting choice is offered.
- Deposits and balance payments are recorded as separate payment entries against one order/receipt.
- Collection and redemption are distinct fulfilment states.
