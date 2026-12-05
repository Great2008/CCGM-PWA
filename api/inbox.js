// api/inbox.js — ONE function for the admin Inbox (Vercel's free plan allows only 12 functions).
//   POST /api/inbox?op=inbound&key=<INBOUND_WEBHOOK_KEY>   Resend "email.received" webhook → saves mail
//   POST /api/inbox?op=send                                admin sends a new email or a reply
//
// inbound: receives mail sent to support@ / enquiries@. The webhook only carries an email id; we never trust
//   the payload — the real message is fetched from Resend with our API key, so a forged request can't create
//   an email that doesn't exist there.
// send:    ADMIN ONLY. Sends from support@ / enquiries@ and saves the sent message in the Inbox.
//
// Vercel env vars: RESEND_API_KEY, INBOUND_WEBHOOK_KEY (any long random string), SUPABASE_URL,
//                  SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY   (optional: INBOX_DOMAIN, default ccgworld.org)
import crypto from 'node:crypto'
import { cors, authenticate, isAdmin, serviceClient, sendRaw, escapeHtml } from '../server/mail.js'

export const config = { maxDuration: 30 }

const DOMAIN = process.env.INBOX_DOMAIN || 'ccgworld.org'

// ── incoming mail ───────────────────────────────────────────────────────────
const MAILBOXES = ['support', 'enquiries']

const addr = s => { const m = String(s || '').match(/<([^>]+)>/); return (m ? m[1] : String(s || '')).trim().toLowerCase() }
const nameOf = s => { const m = String(s || '').match(/^\s*"?([^"<]*?)"?\s*</); return m ? m[1].trim() : '' }
const hdr = (h, name) => { for (const k of Object.keys(h || {})) if (k.toLowerCase() === name) return String(h[k] || ''); return '' }
const cleanSubject = s => String(s || '').replace(/^\s*((re|fwd?|fw)\s*:\s*)+/i, '').trim()
const stripHtml = html => String(html || '')
  .replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '')
  .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|tr|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/\n{3,}/g, '\n\n').trim()

async function inbound(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const expected = process.env.INBOUND_WEBHOOK_KEY
  if (!expected || req.query?.key !== expected) return res.status(401).json({ error: 'Unauthorized' })

  let body = req.body
  if (typeof body === 'string') { try { body = JSON.parse(body) } catch { body = {} } }
  if (body?.type !== 'email.received') return res.status(200).json({ ignored: true })
  const emailId = body?.data?.email_id
  if (!emailId) return res.status(200).json({ ignored: true })

  const sb = serviceClient()
  try {
    // Resend retries failed webhooks, so the same email must never be saved twice.
    const { data: dup } = await sb.from('inbox_messages').select('id').eq('resend_id', emailId).maybeSingle()
    if (dup) return res.status(200).json({ duplicate: true })

    const r = await fetch(`https://api.resend.com/emails/receiving/${emailId}`, {
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}` },
    })
    if (r.status === 404) return res.status(200).json({ ignored: 'unknown email' })
    if (!r.ok) throw new Error(`Resend responded ${r.status}`)
    const mail = await r.json()

    // Which of our addresses was it sent to? Anything else at the domain is ignored (Resend still keeps it).
    const targets = [...(mail.to || []), ...(mail.cc || []), ...(mail.received_for || [])].map(addr)
    const mailbox = MAILBOXES.find(m => targets.includes(`${m}@${DOMAIN}`))
    if (!mailbox) return res.status(200).json({ ignored: 'other address' })

    const fromRaw = mail.from || body.data?.from || ''
    const fromEmail = addr(fromRaw)
    const fromName = nameOf(fromRaw)
    const subject = cleanSubject(mail.subject) || '(no subject)'
    const subjectKey = subject.toLowerCase()
    const text = ((mail.text && mail.text.trim()) ? mail.text : stripHtml(mail.html)).slice(0, 100000)
    const messageId = mail.message_id || hdr(mail.headers, 'message-id') || null
    const inReplyTo = hdr(mail.headers, 'in-reply-to') || null
    const refs = hdr(mail.headers, 'references') || null

    // Find the conversation: by reply headers first, then same sender + same subject, else start a new one.
    let threadId = null
    const ids = [inReplyTo, ...String(refs || '').split(/\s+/)].map(x => (x || '').trim()).filter(Boolean)
    if (ids.length) {
      const { data } = await sb.from('inbox_messages').select('thread_id').in('message_id', ids).limit(1)
      threadId = data?.[0]?.thread_id || null
    }
    if (!threadId) {
      const { data } = await sb.from('inbox_threads').select('id')
        .eq('mailbox', mailbox).eq('contact_email', fromEmail).eq('subject_key', subjectKey)
        .order('last_message_at', { ascending: false }).limit(1)
      threadId = data?.[0]?.id || null
    }
    const snippet = text.replace(/\s+/g, ' ').trim().slice(0, 140)
    const now = new Date().toISOString()
    if (!threadId) {
      const { data: t, error } = await sb.from('inbox_threads').insert({
        mailbox, subject, subject_key: subjectKey, contact_email: fromEmail, contact_name: fromName,
        last_message_at: now, snippet, unread_count: 0,
      }).select('id').single()
      if (error) throw error
      threadId = t.id
    }

    const { error: mErr } = await sb.from('inbox_messages').insert({
      thread_id: threadId, direction: 'in', resend_id: emailId, message_id: messageId,
      in_reply_to: inReplyTo, refs, from_email: fromEmail, from_name: fromName,
      to_emails: (mail.to || []).map(addr), cc_emails: (mail.cc || []).map(addr),
      subject: String(mail.subject || '').slice(0, 300), body_text: text, body_html: mail.html || null,
      attachments: (mail.attachments || []).map(a => ({ filename: a.filename, content_type: a.content_type, size: a.size })),
      is_read: false,
    })
    if (mErr) throw mErr

    const { data: cur } = await sb.from('inbox_threads').select('unread_count').eq('id', threadId).single()
    await sb.from('inbox_threads').update({
      last_message_at: now, snippet, archived: false, unread_count: (cur?.unread_count || 0) + 1,
    }).eq('id', threadId)

    return res.status(200).json({ ok: true })
  } catch (e) {
    console.error('inbound-email failed:', e)
    return res.status(500).json({ error: 'Could not process email' })   // Resend will retry
  }
}

// ── outgoing mail ───────────────────────────────────────────────────────────
const BOX = { support: 'CCG World Support', enquiries: 'CCG World Enquiries' }
const isEmail = s => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(s)

async function send(req, res) {
  if (cors(req, res)) return
  const ctx = await authenticate(req)
  if (!ctx || !(await isAdmin(ctx))) return res.status(401).json({ error: 'Unauthorized' })
  if (!process.env.RESEND_API_KEY) return res.status(500).json({ error: 'RESEND_API_KEY is not set' })

  try {
    const b = req.body || {}
    const text = String(b.text || '').trim()
    let subject = String(b.subject || '').trim().slice(0, 300)
    let mailbox = b.mailbox
    let to = String(b.to || '').trim().toLowerCase()
    if (!text || !subject) return res.status(400).json({ error: 'Subject and message are required' })
    if (text.length > 50000) return res.status(400).json({ error: 'Message is too long' })

    const sb = serviceClient()
    let thread = null
    let headers = {}
    if (b.threadId) {
      const { data: t } = await sb.from('inbox_threads').select('*').eq('id', b.threadId).single()
      if (!t) return res.status(404).json({ error: 'Conversation not found' })
      thread = t
      mailbox = t.mailbox
      if (!to) to = t.contact_email
      const { data: last } = await sb.from('inbox_messages').select('message_id, refs')
        .eq('thread_id', t.id).not('message_id', 'is', null).order('created_at', { ascending: false }).limit(1)
      if (last?.[0]?.message_id) {
        headers['In-Reply-To'] = last[0].message_id
        headers['References'] = `${last[0].refs || ''} ${last[0].message_id}`.trim()
      }
      if (!/^re:/i.test(subject)) subject = `Re: ${subject}`
    }
    if (!BOX[mailbox]) return res.status(400).json({ error: 'Choose support or enquiries' })
    if (!isEmail(to)) return res.status(400).json({ error: 'Enter a valid email address' })

    const fromAddr = `${mailbox}@${DOMAIN}`
    const messageId = `<${crypto.randomUUID()}@${DOMAIN}>`
    headers['Message-ID'] = messageId
    const html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1f2937">${escapeHtml(text).replace(/\r?\n/g, '<br>')}</div>`

    const sent = await sendRaw({
      from: `${BOX[mailbox]} <${fromAddr}>`, to: [to], subject, text, html, reply_to: [fromAddr], headers,
    })

    const now = new Date().toISOString()
    const snippet = text.replace(/\s+/g, ' ').slice(0, 140)
    if (!thread) {
      const clean = subject.replace(/^\s*((re|fwd?|fw)\s*:\s*)+/i, '').trim() || subject
      const { data: t, error } = await sb.from('inbox_threads').insert({
        mailbox, subject: clean, subject_key: clean.toLowerCase(), contact_email: to,
        last_message_at: now, snippet, unread_count: 0,
      }).select('*').single()
      if (error) return res.status(200).json({ ok: true, warning: 'Sent, but could not be saved in the Inbox: ' + error.message })
      thread = t
    }
    const { error: mErr } = await sb.from('inbox_messages').insert({
      thread_id: thread.id, direction: 'out', resend_id: sent?.id || null, message_id: messageId,
      in_reply_to: headers['In-Reply-To'] || null, refs: headers['References'] || null,
      from_email: fromAddr, from_name: BOX[mailbox], to_emails: [to], subject, body_text: text, body_html: html,
      sent_by: ctx.user.id, is_read: true,
    })
    await sb.from('inbox_threads').update({ last_message_at: now, snippet, archived: false }).eq('id', thread.id)
    return res.status(200).json({ ok: true, threadId: thread.id, ...(mErr ? { warning: 'Sent, but not saved: ' + mErr.message } : {}) })
  } catch (e) {
    console.error('inbox-send failed:', e)
    return res.status(500).json({ error: e.message || 'Could not send' })
  }
}

export default async function handler(req, res) {
  const op = req.query?.op
  if (op === 'inbound') return inbound(req, res)
  if (op === 'send') return send(req, res)
  return res.status(404).json({ error: 'Unknown inbox operation' })
}
