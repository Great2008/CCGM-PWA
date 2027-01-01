import { handleRequest } from "./index.ts";
import type { StoreEdgeDependencies } from "./index.ts";

const secret = "test-paystack-secret";
const reference = "CCG-PAY-ABCDEFGHIJKLMNOPQRST";
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
async function signature(body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  return Array.from(bytes, x => x.toString(16).padStart(2, "0")).join("");
}
function makeDeps(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  const calls: string[] = [];
  const deps: StoreEdgeDependencies = {
    env: (name) => {
      const values: Record<string, string> = {
      SUPABASE_URL: "https://disposable.example.invalid",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-role-only",
      PAYSTACK_SECRET_KEY: secret,
      };
      return values[name];
    },
    error: () => {},
    fetch: async (input, init) => { calls.push(String(input)); return handler(input, init); },
  };
  return { deps, calls };
}
Deno.test("webhook rejects an invalid signature without contacting upstream services", async () => {
  const { deps, calls } = makeDeps(async () => new Response("{}"));
  const response = await handleRequest(new Request("https://edge.invalid", {
    method: "POST", headers: { "x-paystack-signature": "invalid" }, body: JSON.stringify({ event: "charge.success" }),
  }), deps);
  assert(response.status === 401, "expected 401");
  assert(calls.length === 0, "no upstream calls expected");
});
Deno.test("webhook acknowledges unrelated events without verification or database writes", async () => {
  const { deps, calls } = makeDeps(async () => new Response("{}"));
  const raw = JSON.stringify({ event: "transfer.success", data: {} });
  const response = await handleRequest(new Request("https://edge.invalid", {
    method: "POST", headers: { "x-paystack-signature": await signature(raw) }, body: raw,
  }), deps);
  const body = await response.json();
  assert(response.status === 200 && body.ignored === true, "unrelated event ignored");
  assert(calls.length === 0, "no upstream calls expected");
});
Deno.test("webhook verifies provider transaction before calling confirmation RPC", async () => {
  const { deps, calls } = makeDeps(async (input) => {
    if (String(input).includes("/transaction/verify/")) return new Response(JSON.stringify({
      status: true, data: { reference, status: "success", amount: 100000, currency: "NGN", id: 1234 },
    }), { status: 200 });
    if (String(input).includes("/rpc/store_confirm_paystack_payment")) return new Response(JSON.stringify({ order_id: "synthetic-order", payment_status: "paid" }), { status: 200 });
    throw new Error("Unexpected URL " + String(input));
  });
  const raw = JSON.stringify({ event: "charge.success", data: { reference, amount: 100000, currency: "NGN" } });
  const response = await handleRequest(new Request("https://edge.invalid", {
    method: "POST", headers: { "x-paystack-signature": await signature(raw) }, body: raw,
  }), deps);
  const body = await response.json();
  assert(response.status === 200 && body.received === true, "webhook acknowledged");
  assert(calls.length === 2 && calls[0].includes("/transaction/verify/") && calls[1].includes("/rpc/store_confirm_paystack_payment"), "provider verify precedes RPC");
});

Deno.test("webhook rejects amount or currency mismatch before confirmation RPC", async () => {
  const { deps, calls } = makeDeps(async (input) => {
    if (String(input).includes("/transaction/verify/")) return new Response(JSON.stringify({
      status: true, data: { reference, status: "success", amount: 99999, currency: "NGN" },
    }), { status: 200 });
    throw new Error("confirmation RPC must not be reached");
  });
  const raw = JSON.stringify({ event: "charge.success", data: { reference, amount: 100000, currency: "NGN" } });
  const response = await handleRequest(new Request("https://edge.invalid", {
    method: "POST", headers: { "x-paystack-signature": await signature(raw) }, body: raw,
  }), deps);
  assert(response.status === 400, "provider amount mismatch must be rejected");
  assert(calls.length === 1 && calls[0].includes("/transaction/verify/"), "only provider verification should run");
});
