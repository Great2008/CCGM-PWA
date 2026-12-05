// api/inbound-email.js — receives mail sent to support@ / enquiries@ (Resend "email.received" webhook)
// and files it in the admin Inbox (tables inbox_threads / inbox_messages).
//
// Webhook URL to give Resend:  https://www.ccgworld.org/api/inbound-email?key=<INBOUND_WEBHOOK_KEY>
// The webhook only carries an email id. We never trust the payload itself: the real message is fetched
// from Resend with our API key, so a forged request can't create an email that doesn't exist there.
//
// Vercel env vars: RESEND_API_KEY, INBOUND_WEBHOOK_KEY (any long random string),
//                  SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY   (optional: INBOX_DOMAIN, default ccgworld.org)
import { serviceClient } from '../server/mail.js'

export const config = { maxDuration: 30 }

const DOMAIN = process.env.INBOX_DOMAIN || 'ccgworld.org'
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

export default async function handler(req, res) {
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
