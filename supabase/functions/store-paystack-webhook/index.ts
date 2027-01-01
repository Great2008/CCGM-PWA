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

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function verifySignature(rawBody: string, signature: string, secret: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  return constantTimeEqual(toHex(new Uint8Array(digest)), signature.toLowerCase());
}

export async function handleRequest(req: Request, deps: StoreEdgeDependencies = defaultDependencies): Promise<Response> {
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const secret = deps.env("PAYSTACK_SECRET_KEY");
  const supabaseUrl = deps.env("SUPABASE_URL");
  const serviceKey = deps.env("SUPABASE_SERVICE_ROLE_KEY");
  if (!secret || !supabaseUrl || !serviceKey) {
    deps.error("Paystack webhook secrets are not fully configured.");
    return json({ error: "Webhook is not configured" }, 503);
  }

  const rawBody = await req.text();
  const signature = req.headers.get("x-paystack-signature") ?? "";
  if (!signature || !(await verifySignature(rawBody, signature, secret))) {
    return json({ error: "Invalid webhook signature" }, 401);
  }

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return json({ error: "Invalid JSON payload" }, 400);
  }

  if (event.event !== "charge.success") return json({ received: true, ignored: true });

  const data = event.data as Record<string, unknown> | undefined;
  const reference = typeof data?.reference === "string" ? data.reference : "";
  const amount = Number(data?.amount);
  const currency = typeof data?.currency === "string" ? data.currency.toUpperCase() : "";
  if (!reference || !Number.isSafeInteger(amount) || amount <= 0 || currency !== "NGN") {
    return json({ error: "Invalid transaction details" }, 400);
  }

  try {
    // Do not trust the webhook body alone: independently verify the transaction with Paystack.
    const verificationResponse = await deps.fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${secret}` } },
    );
    const verification = await verificationResponse.json();
    const verified = verification?.data;
    if (!verificationResponse.ok || verification.status !== true ||
        verified?.status !== "success" || verified?.reference !== reference ||
        Number(verified?.amount) !== amount ||
        String(verified?.currency ?? "").toUpperCase() !== currency) {
      deps.error("Paystack transaction verification did not match webhook:", {
        reference,
        http_status: verificationResponse.status,
        provider_status: verified?.status,
      });
      return json({ error: "Transaction could not be independently verified" }, 400);
    }

    const rpcResponse = await deps.fetch(`${supabaseUrl}/rest/v1/rpc/store_confirm_paystack_payment`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        p_reference: reference,
        p_amount_kobo: amount,
        p_currency: currency,
        p_gateway_payload: {
          status: verified.status,
          reference: verified.reference,
          amount: verified.amount,
          currency: verified.currency,
          paid_at: verified.paid_at ?? null,
          channel: verified.channel ?? null,
          gateway_response: verified.gateway_response ?? null,
          transaction_id: verified.id ?? null,
        },
      }),
    });
    const result = await rpcResponse.json();
    if (!rpcResponse.ok) {
      deps.error("Verified payment could not be applied to Store order:", result);
      return json({ error: "Payment confirmation could not be completed" }, 500);
    }

    return json({ received: true, ...result });
  } catch (error) {
    deps.error("Paystack webhook processing failed:", error);
    return json({ error: "Webhook processing failed" }, 500);
  }
}

if (import.meta.main) {
  Deno.serve((req: Request) => handleRequest(req));
}
