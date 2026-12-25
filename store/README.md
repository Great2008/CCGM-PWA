# CCG WORLD Store

A standalone React + Vite application in the CCGM PWA monorepo, intended for **https://store.ccgworld.org**.

## Architecture

- Independent Vite app and dependency manifest under `store/`.
- Separate Vercel project with the repository root directory set to `store`.
- Supabase connection uses the existing project's public URL and anon key through environment variables.
- Store-specific database migrations and Edge Functions live under `store/supabase/`.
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

## Current implementation stage

The initial storefront shell, responsive design, category navigation, listing detail view, and admin listing-form preview are in place. Database-backed catalogue reads are wired when Supabase environment variables are supplied.

Checkout, Paystack verification, presale/deposit accounting, voucher splitting, event ticket issuance, email delivery, moderator scanning, and staff permissions must be enabled only after the store schema, secure server functions, and RLS policies are installed and tested. The disabled admin save control is intentional until those server-side safeguards exist.

## Listing and entitlement rules

- Physical products: one collection voucher per order line by default, covering the full quantity.
- Voucher splitting is an optional purchase-time choice; each split voucher covers the quantity assigned to it. The split cannot be changed after purchase/collection begins.
- Event tickets: one individual ticket per purchased unit, generated automatically. No ticket-splitting choice is offered.
- Deposits and balance payments are recorded as separate payment entries against one order/receipt.
- Collection and redemption are distinct fulfilment states.
