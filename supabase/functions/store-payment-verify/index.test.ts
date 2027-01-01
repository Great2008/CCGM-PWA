import { handleRequest } from "./index.ts";
import type { StoreEdgeDependencies } from "./index.ts";

const reference = "CCG-PAY-ABCDEFGHIJKLMNOPQRST";
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function makeDeps(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  const calls: string[] = [];
  const deps: StoreEdgeDependencies = {
    env: (name) => {
      const values: Record<string, string> = {
      SUPABASE_URL: "https://disposable.example.invalid",
      SUPABASE_SERVICE_ROLE_KEY: "test-service-role-only",
      PAYSTACK_SECRET_KEY: "test-paystack-secret",
      };
      return values[name];
    },
    error: () => {},
    fetch: async (input, init) => { calls.push(String(input)); return handler(input, init); },
  };
  return { deps, calls };
}
Deno.test("browser verification rejects malformed references without provider calls", async () => {
  const { deps, calls } = makeDeps(async () => new Response("{}"));
  const response = await handleRequest(new Request("https://edge.invalid", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reference: "bad" }),
  }), deps);
  assert(response.status === 400, "expected 400");
  assert(calls.length === 0, "provider must not be called");
});
Deno.test("browser verification does not confirm a pending Paystack transaction", async () => {
  const { deps, calls } = makeDeps(async () => new Response(JSON.stringify({
    status: true, data: { reference, status: "pending", amount: 100000, currency: "NGN" },
  }), { status: 200 }));
  const response = await handleRequest(new Request("https://edge.invalid", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reference }),
  }), deps);
  const body = await response.json();
  assert(response.status === 200 && body.verified === false, "pending payment is not confirmed");
  assert(calls.length === 1, "confirmation RPC must not be called");
});
Deno.test("browser verification confirms only provider-verified transaction details", async () => {
  const { deps, calls } = makeDeps(async (input) => {
    if (String(input).includes("/transaction/verify/")) return new Response(JSON.stringify({
      status: true, data: { reference, status: "success", amount: 100000, currency: "NGN", id: 1234 },
    }), { status: 200 });
    if (String(input).includes("/rpc/store_confirm_paystack_payment")) return new Response(JSON.stringify({ order_id: "synthetic-order", payment_status: "paid" }), { status: 200 });
    throw new Error("Unexpected URL " + String(input));
  });
  const response = await handleRequest(new Request("https://edge.invalid", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reference }),
  }), deps);
  const body = await response.json();
  assert(response.status === 200 && body.verified === true, "verified payment should be confirmed");
  assert(calls.length === 2 && calls[1].includes("/rpc/store_confirm_paystack_payment"), "provider verification precedes RPC");
});

Deno.test("browser verification refuses a provider reference mismatch without confirmation RPC", async () => {
  const { deps, calls } = makeDeps(async () => new Response(JSON.stringify({
    status: true, data: { reference: "CCG-PAY-WRONGREFERENCE000000", status: "success", amount: 100000, currency: "NGN" },
  }), { status: 200 }));
  const response = await handleRequest(new Request("https://edge.invalid", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reference }),
  }), deps);
  assert(response.status === 502, "provider reference mismatch must fail closed");
  assert(calls.length === 1, "confirmation RPC must not be called for mismatched reference");
});

Deno.test("browser verification surfaces reconciliation conflict without claiming payment success", async () => {
  const { deps } = makeDeps(async (input) => {
    if (String(input).includes("/transaction/verify/")) return new Response(JSON.stringify({
      status: true, data: { reference, status: "success", amount: 100000, currency: "NGN" },
    }), { status: 200 });
    return new Response(JSON.stringify({ message: "already processed inconsistently" }), { status: 409 });
  });
  const response = await handleRequest(new Request("https://edge.invalid", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ reference }),
  }), deps);
  const body = await response.json();
  assert(response.status === 409 && body.verified !== true, "RPC conflict must not be reported as verified");
});
