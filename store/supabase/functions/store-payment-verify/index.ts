const allowedOrigins = new Set(["https://store.ccgworld.org", "http://localhost:5173"]);
const corsHeaders = (origin: string) => ({
  "Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://store.ccgworld.org",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
});
const json = (body: unknown, status = 200, origin = "") =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(origin), "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(origin) });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, origin);
  if (origin && !allowedOrigins.has(origin)) return json({ error: "Origin not allowed" }, 403, origin);

  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret || !supabaseUrl || !serviceKey) return json({ error: "Payment verification is not configured yet." }, 503, origin);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: "Invalid request." }, 400, origin); }
  const reference = typeof body.reference === "string" ? body.reference.trim() : "";
  if (!/^CCG-PAY-[A-Z0-9]{20}$/.test(reference)) return json({ error: "Invalid payment reference." }, 400, origin);

  try {
    const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
      headers: { Authorization: `Bearer ${secret}` },
    });
    const result = await response.json();
    if (!response.ok || result.status !== true || result.data?.reference !== reference) {
      return json({ error: "We could not retrieve this payment yet. Please refresh in a moment or contact Store support." }, 502, origin);
    }
    const transaction = result.data;
    if (transaction.status !== "success") {
      return json({ verified: false, payment_status: transaction.status || "pending", message: "Paystack has not confirmed a successful payment yet." }, 200, origin);
    }
    if (String(transaction.currency).toUpperCase() !== "NGN" || !Number.isSafeInteger(Number(transaction.amount))) {
      return json({ error: "The transaction details could not be validated." }, 400, origin);
    }

    const rpcResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/store_confirm_paystack_payment`, {
      method: "POST",
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        p_reference: reference,
        p_amount_kobo: Number(transaction.amount),
        p_currency: String(transaction.currency).toUpperCase(),
        p_gateway_payload: {
          status: transaction.status, reference: transaction.reference, amount: transaction.amount,
          currency: transaction.currency, paid_at: transaction.paid_at ?? null,
          channel: transaction.channel ?? null, gateway_response: transaction.gateway_response ?? null,
          transaction_id: transaction.id ?? null,
        },
      }),
    });
    const confirmed = await rpcResponse.json();
    if (!rpcResponse.ok) {
      console.error("Payment verification could not update the order:", confirmed);
      return json({ error: "Your payment is being reconciled. Please contact Store support with your Paystack reference." }, 409, origin);
    }
    return json({ verified: true, ...confirmed }, 200, origin);
  } catch (error) {
    console.error("Payment status verification failed:", error);
    return json({ error: "We could not verify this payment right now." }, 500, origin);
  }
});
