# Store Edge Function source snapshot

This branch brings the exact deployed Store Edge Function entrypoints under version control before adding deterministic tests. Retrieved read-only from Supabase project gxetxqlzuipiymdmibpt on 2027-01-01. No deployment or function edit was performed.

| Function | Deployed version | verify_jwt | Source SHA-256 |
|---|---:|---:|---|
| store-checkout | 6 | false | 87d0680c584f014fc4e1137da1534aff2c32a694f45d1ce8736491f41753f4d6 |
| store-payment-verify | 4 | false | 87eda49bc6f043acb464d89238ed0cf277ddbae75b30d589a39cd997baf5a9fd |
| store-paystack-webhook | 4 | false | 4f287a35b550ce9d43b09abf3e08c0614a15e1eabaebd2db05da7f5252d4d9aa |

The source is copied verbatim. The next step is to extract request handlers behind injected Paystack/Supabase adapters and add Deno tests. Until those tests exist and pass, this branch must not be deployed.
