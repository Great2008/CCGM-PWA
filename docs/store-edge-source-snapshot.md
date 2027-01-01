# Store Edge Function source snapshot

This branch brings the exact deployed Store Edge Function entrypoints under version control before adding deterministic tests. Retrieved read-only from Supabase project gxetxqlzuipiymdmibpt on 2027-01-01. No deployment or function edit was performed.

| Function | Deployed version | verify_jwt | Source SHA-256 |
|---|---:|---:|---|
| store-checkout | 6 | false | 87d0680c584f014fc4e1137da1534aff2c32a694f45d1ce8736491f41753f4d6 |
| store-payment-verify | 4 | false | 87eda49bc6f043acb464d89238ed0cf277ddbae75b30d589a39cd997baf5a9fd |
| store-paystack-webhook | 4 | false | 4f287a35b550ce9d43b09abf3e08c0614a15e1eabaebd2db05da7f5252d4d9aa |

The original entrypoints were copied verbatim, then refactored to export handleRequest(req, deps) with injected fetch/env/log dependencies while preserving the Deno.serve runtime entrypoint. Mocked Deno tests cover checkout validation, existing authorization URL reuse, successful Paystack initialization and persistence, initialization failure, browser verification validation/pending/success, webhook signature rejection, unrelated event handling, and provider-verification-before-RPC ordering. CI run 53190466224 passed: 10 tests, 0 failures. These are deterministic handler tests, not live Paystack or production HTTP tests. The branch has not been deployed; keep it separate until review and disposable end-to-end tests are complete.
