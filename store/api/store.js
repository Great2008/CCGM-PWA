import QRCode from 'qrcode'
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


async function dbRequest(config, path, options = {}) {
  const response = await fetch(\`\${config.supabaseUrl}/rest/v1/\${path}\`, {
    ...options,
    headers: {
      apikey: config.serviceKey,
      Authorization: \`Bearer \${config.serviceKey}\`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  })
  const data = await response.json().catch(() => null)
  if (!response.ok) throw new Error(data?.message || \`Store database request failed (\${response.status}).\`)
  return data
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char])
}

async function deliverEventTickets(config, orderId) {
  const emailKey = process.env.RESEND_API_KEY
  const fromEmail = process.env.RESEND_FROM_EMAIL
  if (!emailKey || !fromEmail) {
    console.warn('Ticket email is queued: RESEND_API_KEY or RESEND_FROM_EMAIL is missing.')
    return { status: 'pending', reason: 'Email provider is not configured.' }
  }

  const orderRows = await dbRequest(config, \`store_orders?id=eq.\${encodeURIComponent(orderId)}&select=id,order_reference,customer_name,customer_email,total_amount,amount_paid,balance_due\`)
  const order = orderRows?.[0]
  if (!order) throw new Error('Paid order could not be found for ticket email.')
  const itemRows = await dbRequest(config, \`store_order_items?order_id=eq.\${encodeURIComponent(orderId)}&select=id,item_name_snapshot,quantity,attendee_names,product_id\`)
  const itemIds = (itemRows || []).map(item => item.id)
  if (!itemIds.length) return { status: 'skipped', reason: 'Order has no items.' }
  const entitlementRows = await dbRequest(config,
    \`store_entitlements?order_item_id=in.(\${itemIds.map(encodeURIComponent).join(',')})&entitlement_type=eq.event_ticket&select=id,order_item_id,entitlement_number,holder_name,status,metadata&order=issued_at.asc\`)
  if (!entitlementRows?.length) return { status: 'skipped', reason: 'No event tickets were generated.' }

  const outboxPath = 'store_email_outbox?on_conflict=order_id%2Cemail_type'
  await dbRequest(config, outboxPath, {
    method: 'POST',
    headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({
      order_id: orderId,
      email_type: 'event_tickets',
      recipient_email: order.customer_email,
      status: 'pending',
    }),
  })
  const records = await dbRequest(config,
    \`store_email_outbox?order_id=eq.\${encodeURIComponent(orderId)}&email_type=eq.event_tickets&select=id,status\`)
  const record = records?.[0]
  if (!record) throw new Error('Ticket email outbox record could not be created.')
  if (record.status === 'sent') return { status: 'sent', already_sent: true }

  const claimed = await dbRequest(config,
    \`store_email_outbox?id=eq.\${encodeURIComponent(record.id)}&status=in.(pending,failed)&select=id\`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ status: 'sending', last_error: null, updated_at: new Date().toISOString() }),
    })
  if (!claimed?.length) return { status: record.status, reason: 'Another request is already sending this email.' }

  try {
    const itemById = new Map((itemRows || []).map(item => [item.id, item]))
    const attachments = []
    const cards = []
    for (let index = 0; index < entitlementRows.length; index++) {
      const ticket = entitlementRows[index]
      const item = itemById.get(ticket.order_item_id)
      const cid = \`ticket-qr-\${index + 1}\`
      const qr = await QRCode.toBuffer(ticket.entitlement_number, {
        type: 'png', width: 260, margin: 1, errorCorrectionLevel: 'M',
      })
      attachments.push({
        filename: \`\${ticket.entitlement_number}.png\`,
        content: qr.toString('base64'),
        content_type: 'image/png',
        content_id: cid,
      })
      cards.push(\`
        <div style="border:1px solid #e5e7eb;border-radius:14px;padding:18px;margin:16px 0;page-break-inside:avoid">
          <div style="font-size:12px;letter-spacing:1px;color:#64748b;text-transform:uppercase">Admission ticket \${index + 1}</div>
          <h2 style="font-size:18px;margin:8px 0;color:#172554">\${escapeHtml(item?.item_name_snapshot || 'CCG WORLD Event')}</h2>
          <p style="margin:6px 0;color:#334155"><strong>Attendee:</strong> \${escapeHtml(ticket.holder_name || order.customer_name)}</p>
          <p style="margin:6px 0;color:#334155"><strong>Ticket code:</strong> <span style="font-family:monospace;font-weight:700">\${escapeHtml(ticket.entitlement_number)}</span></p>
          <img src="cid:\${cid}" width="150" height="150" alt="QR code for ticket \${index + 1}" style="display:block;margin:14px auto 4px;width:150px;height:150px" />
          <p style="font-size:12px;color:#64748b;text-align:center;margin:4px 0">Present this QR code at the event entrance.</p>
        </div>\`)
    }

    const html = \`<!doctype html><html><body style="margin:0;background:#f8fafc;font-family:Arial,sans-serif;color:#0f172a">
      <div style="max-width:620px;margin:0 auto;padding:28px 16px">
        <div style="background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:24px">
          <p style="font-size:12px;letter-spacing:1.5px;color:#64748b;font-weight:700">CCG WORLD STORE</p>
          <h1 style="font-size:24px;margin:8px 0 12px">Your event tickets are ready</h1>
          <p>Hello \${escapeHtml(order.customer_name)}, your payment is confirmed. Here \${entitlementRows.length === 1 ? 'is your ticket' : 'are your tickets'} for order <strong>\${escapeHtml(order.order_reference)}</strong>.</p>
          \${cards.join('')}
          <p style="font-size:13px;color:#475569">Keep this email safe. Each ticket can be admitted only once. You can also view your purchase in your Store account.</p>
          <p style="margin-top:24px"><a href="https://store.ccgworld.org/account" style="display:inline-block;background:#173b2b;color:#fff;text-decoration:none;padding:12px 18px;border-radius:9px">View my Store account</a></p>
        </div>
        <p style="font-size:12px;color:#94a3b8;text-align:center;padding:14px">One Family. One Faith. One Mission. · CCG WORLD</p>
      </div></body></html>\`
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: \`Bearer \${emailKey}\`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: \`\${process.env.RESEND_FROM_NAME || 'CCG WORLD Store'} <\${fromEmail}>\`,
        to: [order.customer_email],
        subject: \`Your event tickets — \${order.order_reference}\`,
        html,
        attachments,
      }),
    })
    const result = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(result.message || \`Resend rejected the email (\${response.status}).\`)
    await dbRequest(config, \`store_email_outbox?id=eq.\${encodeURIComponent(record.id)}\`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        status: 'sent',
        provider_message_id: result.id || null,
        sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        last_error: null,
      }),
    })
    return { status: 'sent', ticket_count: entitlementRows.length, message_id: result.id || null }
  } catch (error) {
    await dbRequest(config, \`store_email_outbox?id=eq.\${encodeURIComponent(record.id)}\`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ status: 'failed', last_error: String(error.message || error).slice(0, 1000), updated_at: new Date().toISOString() }),
    }).catch(() => {})
    console.error('Ticket email delivery failed:', error.message || error)
    return { status: 'failed', reason: error.message || 'Email delivery failed.' }
  }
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
  const ticketEmail = confirmed.order_id && confirmed.payment_status === 'paid'
    ? await deliverEventTickets(config, confirmed.order_id)
    : { status: 'not_applicable' }
  return { status: 200, body: { verified: true, ...confirmed, ticket_email: ticketEmail } }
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
  const ticketEmail = confirmed.order_id && confirmed.payment_status === 'paid'
    ? await deliverEventTickets(config, confirmed.order_id)
    : { status: 'not_applicable' }
  return { status: 200, body: { received: true, ...confirmed, ticket_email: ticketEmail } }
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
