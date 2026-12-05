// api/inbox-send.js — send a new email, or a reply, from support@ / enquiries@. ADMIN ONLY.
// Saves the sent message in the Inbox so the whole conversation stays in one place.
// Needs a verified Resend domain (ccgworld.org) and the same env vars as the other email routes.
import crypto from 'node:crypto'
import { cors, authenticate, isAdmin, serviceClient, sendRaw, escapeHtml } from '../server/mail.js'

export const config = { maxDuration: 30 }

const DOMAIN = process.env.INBOX_DOMAIN || 'ccgworld.org'
const BOX = { support: 'CCG World Support', enquiries: 'CCG World Enquiries' }
const isEmail = s => /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(s)

export default async function handler(req, res) {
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
