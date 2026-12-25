import { createHmac, timingSafeEqual } from 'node:crypto'

export const config = { api: { bodyParser: false } }

const ALLOWED_ORIGINS = new Set([
  'https://store.ccgworld.org',
  'http://localhost:5173',
])

function send(res, status, body, origin = '') {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Headers', 'content-type, x-idempotency-key')
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
  res.end(JSON.stringify(body))
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > 1024 * 1024) throw new Error('Request body is too large.')
    chunks.push(Buffer.from(chunk))
  }
  return Buffer.concat(chunks).toString('utf8')
}

function getConfig() {
  const supabaseUrl = process.env.SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const paystackSecret = process.env.PAYSTACK_SECRET_KEY
  if (!supabaseUrl || !serviceKey || !paystackSecret) {
    throw new Error('The Store payment service is not configured.')
  }
  return { supabaseUrl: supabaseUrl.replace(/\/$/, ''), serviceKey, paystackSecret }
}

async function supabaseRpc(config, name, body) {
  const response = await fetch(`${config.supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: config.serviceKey,
      Authorization: `Bearer ${config.serviceKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(data.message || data.error || 'The Store database request failed.')
    error.status = response.status
    throw error
  }
  return data
}

async function checkout(config, req, body) {
  const idempotencyKey = req.headers['x-idempotency-key'] || body.idempotency_key || ''
  if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 16 || idempotencyKey.length > 128) {
    return { status: 400, body: { error: 'Invalid checkout reference.' } }
  }
  const order = await supabaseRpc(config, 'store_create_checkout_order', {
    p_payload: body,
    p_idempotency_key: idempotencyKey,
  })
  if (order.authorization_url) return { status: 200, body: order }

  const amountKobo = Math.round(Number(order.amount) * 100)
  if (!Number.isSafeInteger(amountKobo) || amountKobo < 100 || !order.payment_reference || !order.payment_id) {
    return { status: 400, body: { error: 'The payment amount or reference is invalid.' } }
  }
  const email = body.customer && typeof body.customer === 'object' ? body.customer.email : ''
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { status: 400, body: { error: 'A valid customer email is required.' } }
  }

  const paystackResponse = await fetch('https://api.paystack.co/transaction/initialize', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.paystackSecret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      amount: amountKobo,
      currency: 'NGN',
      reference: order.payment_reference,
      callback_url: 'https://store.ccgworld.org/payment/verify',
      metadata: { order_id: order.order_id, order_reference: order.order_reference },
    }),
  })
  const paystack = await paystackResponse.json().catch(() => ({}))
  if (!paystackResponse.ok || !paystack.status || !paystack.data?.authorization_url) {
    console.error('Paystack initialization failed:', paystack.message || paystackResponse.status)
    return { status: 502, body: { error: 'Payment could not be started. A temporary stock hold may remain; please contact Store support before retrying.' } }
  }

  const saved = await fetch(`${config.supabaseUrl}/rest/v1/store_payments?id=eq.${encodeURIComponent(order.payment_id)}`, {
    method: 'PATCH',
    headers: {
      apikey: config.serviceKey,
      Authorization: `Bearer ${config.serviceKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal',
    },
    body: JSON.stringify({
      status: 'pending',
      provider_reference: order.payment_reference,
      provider_payload: {
        authorization_url: paystack.data.authorization_url,
        access_code: paystack.data.access_code,
        initialization_status: paystack.status,
      },
    }),
  })
  if (!saved.ok) {
    console.error('Could not persist Paystack initialization:', saved.status, await saved.text())
    return { status: 502, body: { error: 'Payment was initialized but could not be saved. Please contact Store support before retrying.' } }
  }
  return { status: 200, body: { ...order, authorization_url: paystack.data.authorization_url } }
}

async function verifyPayment(config, body) {
  const reference = typeof body.reference === 'string' ? body.reference.trim() : ''
  if (!/^CCG-PAY-[A-Z0-9]{20}$/.test(reference)) {
    return { status: 400, body: { error: 'Invalid payment reference.' } }
  }
  const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${config.paystackSecret}` },
  })
  const result = await response.json().catch(() => ({}))
  if (!response.ok || result.status !== true || result.data?.reference !== reference) {
    return { status: 502, body: { error: 'We could not retrieve this payment yet. Please refresh in a moment or contact Store support.' } }
  }
  const transaction = result.data
  if (transaction.status !== 'success') {
    return { status: 200, body: { verified: false, payment_status: transaction.status || 'pending', message: 'Paystack has not confirmed a successful payment yet.' } }
  }
  if (String(transaction.currency).toUpperCase() !== 'NGN' || !Number.isSafeInteger(Number(transaction.amount))) {
    return { status: 400, body: { error: 'The transaction details could not be validated.' } }
  }
  const confirmed = await supabaseRpc(config, 'store_confirm_paystack_payment', {
    p_reference: reference,
    p_amount_kobo: Number(transaction.amount),
    p_currency: String(transaction.currency).toUpperCase(),
    p_gateway_payload: {
      status: transaction.status,
      reference: transaction.reference,
      amount: transaction.amount,
      currency: transaction.currency,
      paid_at: transaction.paid_at ?? null,
      channel: transaction.channel ?? null,
      gateway_response: transaction.gateway_response ?? null,
      transaction_id: transaction.id ?? null,
    },
  })
  return { status: 200, body: { verified: true, ...confirmed } }
}

function verifyWebhookSignature(rawBody, signature, secret) {
  if (typeof signature !== 'string' || !/^[a-f0-9]{128}$/i.test(signature)) return false
  const expected = createHmac('sha512', secret).update(rawBody, 'utf8').digest()
  const supplied = Buffer.from(signature, 'hex')
  return supplied.length === expected.length && timingSafeEqual(supplied, expected)
}

async function webhook(config, rawBody, signature) {
  if (!verifyWebhookSignature(rawBody, signature, config.paystackSecret)) {
    return { status: 401, body: { error: 'Invalid webhook signature.' } }
  }
  let event
  try { event = JSON.parse(rawBody) } catch {
    return { status: 400, body: { error: 'Invalid JSON payload.' } }
  }
  if (event.event !== 'charge.success') return { status: 200, body: { received: true, ignored: true } }

  const data = event.data || {}
  const reference = typeof data.reference === 'string' ? data.reference : ''
  const amount = Number(data.amount)
  const currency = typeof data.currency === 'string' ? data.currency.toUpperCase() : ''
  if (!/^CCG-PAY-[A-Z0-9]{20}$/.test(reference) || !Number.isSafeInteger(amount) || amount <= 0 || currency !== 'NGN') {
    return { status: 400, body: { error: 'Invalid transaction details.' } }
  }

  // Never trust the webhook payload alone. Verify the transaction independently with Paystack.
  const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${config.paystackSecret}` },
  })
  const result = await response.json().catch(() => ({}))
  const transaction = result.data
  if (!response.ok || result.status !== true || transaction?.status !== 'success' ||
      transaction.reference !== reference || Number(transaction.amount) !== amount ||
      String(transaction.currency || '').toUpperCase() !== currency) {
    console.error('Webhook transaction verification mismatch:', reference)
    return { status: 400, body: { error: 'Transaction could not be independently verified.' } }
  }

  const confirmed = await supabaseRpc(config, 'store_confirm_paystack_payment', {
    p_reference: reference,
    p_amount_kobo: amount,
    p_currency: currency,
    p_gateway_payload: {
      status: transaction.status,
      reference: transaction.reference,
      amount: transaction.amount,
      currency: transaction.currency,
      paid_at: transaction.paid_at ?? null,
      channel: transaction.channel ?? null,
      gateway_response: transaction.gateway_response ?? null,
      transaction_id: transaction.id ?? null,
    },
  })
  return { status: 200, body: { received: true, ...confirmed } }
}

export default async function handler(req, res) {
  const origin = req.headers.origin || ''
  if (req.method === 'OPTIONS') {
    res.statusCode = 204
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', 'content-type, x-idempotency-key')
    if (ALLOWED_ORIGINS.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin)
      res.setHeader('Vary', 'Origin')
    }
    return res.end()
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' }, origin)

  const action = String(req.query?.action || '')
  if (!['checkout', 'verify', 'webhook'].includes(action)) return send(res, 404, { error: 'Unknown Store payment action.' }, origin)
  if (action !== 'webhook' && origin && !ALLOWED_ORIGINS.has(origin)) {
    return send(res, 403, { error: 'Origin not allowed.' }, origin)
  }

  let rawBody
  try { rawBody = await readBody(req) } catch (error) {
    return send(res, 413, { error: error.message || 'Request body is too large.' }, origin)
  }
  let body = {}
  if (action !== 'webhook') {
    try { body = rawBody ? JSON.parse(rawBody) : {} } catch {
      return send(res, 400, { error: 'Invalid request body.' }, origin)
    }
  }

  try {
    const paymentConfig = getConfig()
    const result = action === 'checkout'
      ? await checkout(paymentConfig, req, body)
      : action === 'verify'
        ? await verifyPayment(paymentConfig, body)
        : await webhook(paymentConfig, rawBody, req.headers['x-paystack-signature'])
    return send(res, result.status, result.body, origin)
  } catch (error) {
    console.error('Store payment API error:', error.message || error)
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 600 ? error.status : 500
    return send(res, status, { error: status === 500 ? 'The Store payment service encountered an error.' : error.message }, origin)
  }
}
