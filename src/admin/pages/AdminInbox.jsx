import { useState, useEffect, useCallback } from 'react'
import { useAdmin } from '../AdminApp'
import supabaseAdmin from '../../lib/supabase'
import { invokeApi } from '../../lib/api'
import { useIsMobile } from '../hooks/useIsMobile'

// Shared inbox for support@ and enquiries@. Admins and super admins only (enforced by the database too).
// Incoming mail is shown as plain text only — HTML from outside is never rendered, so it can't run code or hide links.

const BOXES = [
  { id: 'support',   label: 'Support',   addr: 'support@ccgworld.org' },
  { id: 'enquiries', label: 'Enquiries', addr: 'enquiries@ccgworld.org' },
]

const when = iso => {
  const d = new Date(iso); if (isNaN(d)) return ''
  const today = new Date()
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' })
}
const fullWhen = iso => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const size = n => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round((n || 0) / 1024)) + ' KB')

const btn = (bg, color, extra) => ({ padding: '9px 16px', borderRadius: 10, border: 'none', background: bg, color, fontWeight: 700, fontSize: '0.84rem', cursor: 'pointer', fontFamily: 'var(--font-body)', ...extra })
const field = { width: '100%', padding: '10px 14px', borderRadius: 10, border: '1.5px solid #e2e8f0', fontSize: '0.9rem', fontFamily: 'var(--font-body)', outline: 'none', boxSizing: 'border-box' }

export default function AdminInbox() {
  const { showToast, logAction } = useAdmin()
  const isMobile = useIsMobile()
  const [threads, setThreads]   = useState([])
  const [loading, setLoading]   = useState(true)
  const [loadError, setLoadError] = useState('')
  const [box, setBox]           = useState('all')
  const [archived, setArchived] = useState(false)
  const [search, setSearch]     = useState('')
  const [selected, setSelected] = useState(null)
  const [msgs, setMsgs]         = useState([])
  const [msgsLoading, setMsgsLoading] = useState(false)
  const [reply, setReply]       = useState('')
  const [sending, setSending]   = useState(false)
  const [compose, setCompose]   = useState(null)   // { mailbox, to, subject, text } | null

  const loadThreads = useCallback(async () => {
    const { data, error } = await supabaseAdmin.from('inbox_threads').select('*')
      .eq('archived', archived).order('last_message_at', { ascending: false }).limit(300)
    if (error) setLoadError(error.message); else { setThreads(data || []); setLoadError('') }
    setLoading(false)
  }, [archived])

  useEffect(() => { setLoading(true); loadThreads() }, [loadThreads])
  useEffect(() => {   // new mail shows up on its own, only while the page is open and visible
    const t = setInterval(() => { if (document.visibilityState === 'visible') loadThreads() }, 30000)
    return () => clearInterval(t)
  }, [loadThreads])

  const unread = id => threads.filter(t => (id === 'all' || t.mailbox === id) && t.unread_count > 0).length
  const q = search.trim().toLowerCase()
  const visible = threads.filter(t => (box === 'all' || t.mailbox === box) &&
    (!q || [t.subject, t.contact_email, t.contact_name, t.snippet].some(v => String(v || '').toLowerCase().includes(q))))

  const loadMessages = async id => {
    const { data } = await supabaseAdmin.from('inbox_messages').select('*').eq('thread_id', id).order('created_at', { ascending: true })
    setMsgs(data || [])
  }

  const openThread = async t => {
    setSelected(t); setReply(''); setMsgs([]); setMsgsLoading(true)
    await loadMessages(t.id)
    setMsgsLoading(false)
    if (t.unread_count > 0) {
      await supabaseAdmin.from('inbox_messages').update({ is_read: true }).eq('thread_id', t.id).eq('direction', 'in').eq('is_read', false)
      await supabaseAdmin.from('inbox_threads').update({ unread_count: 0 }).eq('id', t.id)
      setThreads(ts => ts.map(x => x.id === t.id ? { ...x, unread_count: 0 } : x))
    }
  }

  const markUnread = async () => {
    const lastIn = [...msgs].reverse().find(m => m.direction === 'in')
    if (lastIn) await supabaseAdmin.from('inbox_messages').update({ is_read: false }).eq('id', lastIn.id)
    await supabaseAdmin.from('inbox_threads').update({ unread_count: 1 }).eq('id', selected.id)
    setSelected(null); loadThreads()
  }

  const setArchive = async flag => {
    const { error } = await supabaseAdmin.from('inbox_threads').update({ archived: flag }).eq('id', selected.id)
    if (error) { showToast(error.message, 'error'); return }
    showToast(flag ? 'Archived' : 'Moved back to the inbox')
    setSelected(null); loadThreads()
  }

  const lastIn = [...msgs].reverse().find(m => m.direction === 'in')
  const replyTo = lastIn?.from_email || selected?.contact_email

  const sendReply = async () => {
    if (!reply.trim()) return
    setSending(true)
    const { data, error } = await invokeApi('inbox?op=send', { body: { threadId: selected.id, to: replyTo, subject: selected.subject, text: reply } })
    setSending(false)
    if (error) { showToast(error.message, 'error'); return }
    if (data?.warning) showToast(data.warning, 'error'); else showToast('Reply sent')
    logAction('inbox_reply', selected.subject, replyTo)
    setReply(''); await loadMessages(selected.id); loadThreads()
  }

  const sendCompose = async () => {
    setSending(true)
    const { data, error } = await invokeApi('inbox?op=send', { body: compose })
    setSending(false)
    if (error) { showToast(error.message, 'error'); return }
    if (data?.warning) showToast(data.warning, 'error'); else showToast('Email sent')
    logAction('inbox_send', compose.subject, compose.to)
    setCompose(null); loadThreads()
  }

  // ── pieces ─────────────────────────────────────────────────────────────
  const list = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {loading && <div style={{ padding: 30, textAlign: 'center', color: 'var(--text-light)' }}>Loading…</div>}
      {!loading && loadError && <div style={{ padding: 16, borderRadius: 12, background: '#fef2f2', color: '#991b1b', fontSize: '0.84rem' }}>Could not load the inbox: {loadError}</div>}
      {!loading && !loadError && visible.length === 0 && (
        <div style={{ background: 'white', borderRadius: 14, padding: '40px 20px', textAlign: 'center', color: 'var(--text-light)' }}>
          {archived ? 'Nothing archived.' : 'No emails yet.'}
        </div>
      )}
      {visible.map(t => (
        <div key={t.id} onClick={() => openThread(t)}
          style={{ background: selected?.id === t.id ? '#f0fdf4' : 'white', borderRadius: 14, padding: '12px 14px', cursor: 'pointer', boxShadow: '0 1px 6px rgba(0,0,0,0.06)', borderLeft: '4px solid ' + (t.unread_count > 0 ? 'var(--brand-mid)' : 'transparent') }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
            <div style={{ fontWeight: t.unread_count > 0 ? 800 : 600, color: 'var(--text-dark)', fontSize: '0.9rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {t.contact_name || t.contact_email}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-light)', flexShrink: 0 }}>{when(t.last_message_at)}</div>
          </div>
          <div style={{ fontWeight: t.unread_count > 0 ? 700 : 500, fontSize: '0.84rem', color: 'var(--text-dark)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: 2 }}>{t.subject}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 2 }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-light)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.snippet}</div>
            <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '2px 8px', borderRadius: 20, background: '#f1f5f9', color: '#475569', flexShrink: 0 }}>{t.mailbox}</span>
          </div>
        </div>
      ))}
    </div>
  )

  const thread = selected && (
    <div style={{ background: 'white', borderRadius: 16, padding: isMobile ? 14 : 20, boxShadow: '0 1px 8px rgba(0,0,0,0.06)' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <button onClick={() => setSelected(null)} style={btn('#f1f5f9', 'var(--text-mid)')}>← Back</button>
        <button onClick={() => setArchive(!selected.archived)} style={btn('#f1f5f9', 'var(--text-mid)')}>{selected.archived ? '📥 Move to inbox' : '🗄 Archive'}</button>
        <button onClick={markUnread} style={btn('#f1f5f9', 'var(--text-mid)')}>Mark unread</button>
      </div>
      <h2 style={{ fontFamily: 'var(--font-display)', color: 'var(--brand-deep)', fontSize: '1.2rem', margin: '0 0 4px', wordBreak: 'break-word' }}>{selected.subject}</h2>
      <div style={{ fontSize: '0.78rem', color: 'var(--text-light)', marginBottom: 14 }}>
        {selected.contact_name ? selected.contact_name + ' · ' : ''}{selected.contact_email} · via {selected.mailbox}@ccgworld.org
      </div>
      {msgsLoading && <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-light)' }}>Loading…</div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {msgs.map(m => (
          <div key={m.id} style={{ alignSelf: m.direction === 'out' ? 'flex-end' : 'flex-start', maxWidth: '94%', background: m.direction === 'out' ? '#ecfdf5' : '#f8fafc', border: '1px solid ' + (m.direction === 'out' ? '#bbf7d0' : '#e2e8f0'), borderRadius: 14, padding: '10px 14px' }}>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-light)', marginBottom: 6 }}>
              <strong style={{ color: 'var(--text-mid)' }}>{m.direction === 'out' ? 'You (' + m.from_email + ')' : (m.from_name || m.from_email)}</strong> · {fullWhen(m.created_at)}
            </div>
            <div style={{ fontSize: '0.9rem', color: 'var(--text-dark)', lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{m.body_text}</div>
            {Array.isArray(m.attachments) && m.attachments.length > 0 && (
              <div style={{ marginTop: 8, fontSize: '0.74rem', color: 'var(--text-light)' }}>
                {m.attachments.map((a, i) => <div key={i}>📎 {a.filename} ({size(a.size)})</div>)}
                <div style={{ fontStyle: 'italic' }}>Attachments can be opened from the Resend dashboard for now.</div>
              </div>
            )}
          </div>
        ))}
      </div>
      <div style={{ marginTop: 16, borderTop: '1px solid #e2e8f0', paddingTop: 14 }}>
        <div style={{ fontSize: '0.76rem', color: 'var(--text-light)', marginBottom: 6 }}>Reply to <strong>{replyTo}</strong> from {selected.mailbox}@ccgworld.org</div>
        <textarea value={reply} onChange={e => setReply(e.target.value)} rows={5} placeholder="Write your reply…" style={{ ...field, resize: 'vertical' }} />
        <div style={{ marginTop: 10 }}>
          <button onClick={sendReply} disabled={sending || !reply.trim()} style={btn('var(--brand-mid)', 'white', { opacity: (sending || !reply.trim()) ? 0.5 : 1 })}>{sending ? 'Sending…' : '📤 Send reply'}</button>
        </div>
      </div>
    </div>
  )

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ fontFamily: 'var(--font-display)', color: 'var(--brand-deep)', fontSize: '1.7rem', margin: '0 0 4px' }}>📬 Inbox</h1>
          <p style={{ color: 'var(--text-light)', margin: 0, fontSize: '0.86rem' }}>support@ and enquiries@ · {unread('all')} unread</p>
        </div>
        <button onClick={() => setCompose({ mailbox: 'support', to: '', subject: '', text: '' })} style={btn('var(--brand-mid)', 'white')}>✏️ Compose</button>
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        {[{ id: 'all', label: 'All' }, ...BOXES].map(b => (
          <button key={b.id} onClick={() => setBox(b.id)}
            style={btn(box === b.id ? 'var(--brand-mid)' : '#f1f5f9', box === b.id ? 'white' : 'var(--text-mid)', { borderRadius: 30, padding: '8px 18px' })}>
            {b.label}{unread(b.id) > 0 ? ` (${unread(b.id)})` : ''}
          </button>
        ))}
        <button onClick={() => { setArchived(a => !a); setSelected(null) }}
          style={btn(archived ? '#475569' : '#f1f5f9', archived ? 'white' : 'var(--text-mid)', { borderRadius: 30, padding: '8px 18px' })}>🗄 Archived</button>
      </div>
      <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search sender, subject or text…" style={{ ...field, marginBottom: 14, borderRadius: 30 }} />

      {isMobile ? (selected ? thread : list) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 380px) 1fr', gap: 18, alignItems: 'start' }}>
          {list}
          {thread || <div style={{ background: 'white', borderRadius: 16, padding: '60px 20px', textAlign: 'center', color: 'var(--text-light)' }}>Select an email to read it.</div>}
        </div>
      )}

      {compose && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 20 }}
          onClick={e => { if (e.target === e.currentTarget) setCompose(null) }}>
          <div style={{ background: 'white', borderRadius: 18, padding: 24, width: '100%', maxWidth: 520, maxHeight: '92vh', overflowY: 'auto', boxShadow: '0 24px 80px rgba(0,0,0,0.3)' }}>
            <h3 style={{ fontFamily: 'var(--font-display)', color: 'var(--brand-deep)', fontSize: '1.2rem', margin: '0 0 14px' }}>✏️ New email</h3>
            <label style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-mid)' }}>From</label>
            <select value={compose.mailbox} onChange={e => setCompose(c => ({ ...c, mailbox: e.target.value }))} style={{ ...field, marginBottom: 10 }}>
              {BOXES.map(b => <option key={b.id} value={b.id}>{b.addr}</option>)}
            </select>
            <label style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-mid)' }}>To</label>
            <input type="email" value={compose.to} onChange={e => setCompose(c => ({ ...c, to: e.target.value }))} placeholder="name@example.com" style={{ ...field, marginBottom: 10 }} />
            <label style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-mid)' }}>Subject</label>
            <input value={compose.subject} onChange={e => setCompose(c => ({ ...c, subject: e.target.value }))} style={{ ...field, marginBottom: 10 }} />
            <label style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-mid)' }}>Message</label>
            <textarea value={compose.text} onChange={e => setCompose(c => ({ ...c, text: e.target.value }))} rows={7} style={{ ...field, resize: 'vertical', marginBottom: 14 }} />
            <div style={{ display: 'flex', gap: 10 }}>
              <button onClick={() => setCompose(null)} style={btn('white', 'var(--text-mid)', { flex: 1, border: '1.5px solid #e2e8f0' })}>Cancel</button>
              <button onClick={sendCompose} disabled={sending || !compose.to.trim() || !compose.subject.trim() || !compose.text.trim()}
                style={btn('var(--brand-mid)', 'white', { flex: 1, opacity: (sending || !compose.to.trim() || !compose.subject.trim() || !compose.text.trim()) ? 0.5 : 1 })}>
                {sending ? 'Sending…' : 'Send'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
