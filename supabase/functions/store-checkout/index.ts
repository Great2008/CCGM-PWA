export interface StoreEdgeDependencies {
  fetch: typeof fetch;
  env: (name: string) => string | undefined;
  error: (...args: unknown[]) => void;
}

const defaultDependencies: StoreEdgeDependencies = {
  fetch: (...args) => fetch(...args),
  env: (name) => Deno.env.get(name),
  error: (...args) => console.error(...args),
};

const allowedOrigins = new Set(["https://store.ccgworld.org", "http://localhost:5173"]);
const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://store.ccgworld.org",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-idempotency-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const json = (body: unknown, status = 200, origin = "") =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(origin), "Content-Type": "application/json" } });

export async function handleRequest(req: Request, deps: StoreEdgeDependencies = defaultDependencies): Promise<Response> {
  const origin = req.headers.get("origin") ?? "";
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, origin);
  if (origin && !allowedOrigins.has(origin)) return json({ error: "Origin not allowed" }, 403, origin);

  const supabaseUrl = deps.env("SUPABASE_URL");
  const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
  const paystackSecret = deps.env("PAYSTACK_SECRET_KEY");
  if (!supabaseUrl || !serviceKey || !paystackSecret) {
    deps.error("Checkout secrets are not fully configured.");
    return json({ error: "Secure checkout is being configured. Please try again later." }, 503, origin);
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Invalid request body." }, 400, origin); }
  const idempotencyKey = req.headers.get("x-idempotency-key") ?? String(body.idempotency_key ?? "");
  if (idempotencyKey.length < 16 || idempotencyKey.length > 128) return json({ error: "Invalid checkout reference." }, 400, origin);

  try {
    const rpcResponse = await deps.fetch(`${supabaseUrl}/rest/v1/rpc/store_create_checkout_order`, {
      method: "POST",
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_payload: body, p_idempotency_key: idempotencyKey }),
    });
    const order = await rpcResponse.json();
    if (!rpcResponse.ok) {
      deps.error("Order validation failed:", order);
      return json({ error: typeof order.message === "string" ? order.message : "We could not prepare this order." }, 400, origin);
    }

    if (order.authorization_url) return json({ ...order, authorization_url: order.authorization_url }, 200, origin);

    const amountKobo = Math.round(Number(order.amount) * 100);
    if (!Number.isSafeInteger(amountKobo) || amountKobo < 100) return json({ error: "The payment amount is invalid." }, 400, origin);
    const paystackResponse = await deps.fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: { Authorization: `Bearer ${paystackSecret}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: body.customer && typeof body.customer === "object" ? (body.customer as Record<string, unknown>).email : undefined,
        amount: amountKobo,
        currency: "NGN",
        reference: order.payment_reference,
        callback_url: "https://store.ccgworld.org/payment/verify",
        metadata: { order_id: order.order_id, order_reference: order.order_reference },
      }),
    });
    const paystack = await paystackResponse.json();
    if (!paystackResponse.ok || !paystack.status || !paystack.data?.authorization_url) {
      deps.error("Paystack initialization failed:", paystack);
      return json({ error: "Payment could not be started. A temporary stock hold may remain while checkout is reviewed; please avoid repeated attempts." }, 502, origin);
    }

    const saved = await deps.fetch(`${supabaseUrl}/rest/v1/store_payments?id=eq.${order.payment_id}`, {
      method: "PATCH",
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ status: "pending", provider_reference: order.payment_reference, provider_payload: {
        authorization_url: paystack.data.authorization_url, access_code: paystack.data.access_code,
        initialization_status: paystack.status,
      } }),
    });
    if (!saved.ok) {
      deps.error("Could not persist payment initialization:", await saved.text());
      return json({ error: "Payment was initialized but could not be saved. Please contact Store support before retrying." }, 502, origin);
    }
    return json({ ...order, authorization_url: paystack.data.authorization_url }, 200, origin);
  } catch (error) {
    deps.error("Unexpected checkout error:", error);
    return json({ error: "An unexpected checkout error occurred." }, 500, origin);
  }
}

if (import.meta.main) {
  Deno.serve((req: Request) => handleRequest(req));
}
