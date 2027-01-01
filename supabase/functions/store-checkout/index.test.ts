import { handleRequest } from "./index.ts";
import type { StoreEdgeDependencies } from "./index.ts";

const env = (name: string) => {
  const values: Record<string, string> = {
  SUPABASE_URL: "https://disposable.example.invalid",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-only",
  PAYSTACK_SECRET_KEY: "test-paystack-secret",
  };
  return values[name];
};

function makeDeps(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const deps: StoreEdgeDependencies = {
    env,
    error: () => {},
    fetch: async (input, init) => {
      calls.push({ url: String(input), init });
      return handler(input, init);
    },
  };
  return { deps, calls };
}

const order = {
  order_id: "b2000000-0000-4000-8000-000000000001",
  order_reference: "CCG-DISPOSABLE",
  payment_id: "d4000000-0000-4000-8000-000000000001",
  payment_reference: "CCG-PAY-ABCDEFGHIJKLMNOPQRST",
  amount: 1500,
  currency: "NGN",
};

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

Deno.test("checkout rejects non-POST and malformed idempotency key before network calls", async () => {
  const { deps, calls } = makeDeps(async () => new Response("{}"));
  const method = await handleRequest(new Request("https://edge.invalid", { method: "GET" }), deps);
  assert(method.status === 405, "expected 405");
  const invalid = await handleRequest(new Request("https://edge.invalid", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({}),
  }), deps);
  assert(invalid.status === 400, "expected invalid key to return 400");
  assert(calls.length === 0, "no upstream calls expected");
});

Deno.test("checkout reuses existing authorization URL without initializing Paystack again", async () => {
  const { deps, calls } = makeDeps(async () => new Response(JSON.stringify({
    ...order, authorization_url: "https://checkout.paystack.test/authorize",
  }), { status: 200 }));
  const response = await handleRequest(new Request("https://edge.invalid", {
    method: "POST",
    headers: { "content-type": "application/json", "x-idempotency-key": "ccg-idempotency-key-0001" },
    body: JSON.stringify({ customer: { email: "test@example.invalid" }, items: [] }),
  }), deps);
  const data = await response.json();
  assert(response.status === 200, "expected success");
  assert(data.authorization_url === "https://checkout.paystack.test/authorize", "existing URL should be returned");
  assert(calls.length === 1, "only checkout RPC should be called");
});

Deno.test("checkout initializes Paystack from server-calculated amount and persists authorization", async () => {
  const { deps, calls } = makeDeps(async (input) => {
    const url = String(input);
    if (url.includes("/rpc/store_create_checkout_order")) return new Response(JSON.stringify(order), { status: 200 });
    if (url.includes("/transaction/initialize")) return new Response(JSON.stringify({
      status: true, data: { authorization_url: "https://checkout.paystack.test/new", access_code: "test-access" },
    }), { status: 200 });
    if (url.includes("/store_payments?")) return new Response(null, { status: 204 });
    throw new Error("Unexpected URL " + url);
  });
  const response = await handleRequest(new Request("https://edge.invalid", {
    method: "POST",
    headers: { "content-type": "application/json", "x-idempotency-key": "ccg-idempotency-key-0002" },
    body: JSON.stringify({ customer: { email: "test@example.invalid" }, items: [{ product_id: "synthetic" }] }),
  }), deps);
  const data = await response.json();
  assert(response.status === 200, "expected success");
  assert(data.authorization_url === "https://checkout.paystack.test/new", "authorization URL returned");
  const init = calls.find(x => x.url.includes("/transaction/initialize"));
  assert(!!init, "Paystack initialize called");
  const payload = JSON.parse(String(init.init?.body));
  assert(payload.amount === 150000 && payload.currency === "NGN", "amount is converted from server RPC result");
  assert(calls.some(x => x.url.includes("/store_payments?")), "payment initialization persisted");
});

Deno.test("checkout initialization failure returns 502 and does not persist a false success", async () => {
  const { deps, calls } = makeDeps(async (input) => {
    const url = String(input);
    if (url.includes("/rpc/store_create_checkout_order")) return new Response(JSON.stringify(order), { status: 200 });
    if (url.includes("/transaction/initialize")) return new Response(JSON.stringify({ status: false, message: "test failure" }), { status: 400 });
    throw new Error("Unexpected URL " + url);
  });
  const response = await handleRequest(new Request("https://edge.invalid", {
    method: "POST",
    headers: { "content-type": "application/json", "x-idempotency-key": "ccg-idempotency-key-0003" },
    body: JSON.stringify({ customer: { email: "test@example.invalid" }, items: [{ product_id: "synthetic" }] }),
  }), deps);
  assert(response.status === 502, "expected gateway failure");
  assert(!calls.some(x => x.url.includes("/store_payments?")), "failed initialization must not be persisted as success");
});
