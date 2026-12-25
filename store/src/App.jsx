import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, BookOpen, CalendarDays, Check,
  ChevronDown, Church, Download, ExternalLink, Filter, Heart, Menu, Search,
  ShieldCheck, ShoppingBag, Smartphone, Ticket, X
} from 'lucide-react'
import { isSupabaseConfigured, supabase } from './lib/supabase'

const categories = [
  { id: 'all', label: 'Everything' },
  { id: 'apps', label: 'Official apps' },
  { id: 'publications', label: 'Publications' },
  { id: 'events', label: 'Events & tickets' },
  { id: 'resources', label: 'Resources' },
]
const money = (amount) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(Number(amount || 0))

function Brand({ light = false }) {
  return <a className={`brand ${light ? 'brand-light' : ''}`} href="/" aria-label="CCG WORLD Store home">
    <span className="brand-mark"><Church size={19} strokeWidth={1.8}/></span>
    <span><strong>CCG WORLD</strong><small>OFFICIAL STORE</small></span>
  </a>
}

function Header({ count, onCart }) {
  const [open, setOpen] = useState(false)
  return <header className="site-header">
    <div className="header-inner">
      <Brand />
      <nav className={open ? 'nav nav-open' : 'nav'}>
        <a href="#discover" onClick={() => setOpen(false)}>Discover</a>
        <a href="#apps" onClick={() => setOpen(false)}>Applications</a>
        <a href="#publications" onClick={() => setOpen(false)}>Publications</a>
        <a href="#events" onClick={() => setOpen(false)}>Events</a>
      </nav>
      <div className="header-actions">
        <button className="icon-button cart-button" onClick={onCart} aria-label="Open basket"><ShoppingBag size={18}/>{count > 0 && <span>{count}</span>}</button>
        <button className="icon-button menu-button" onClick={() => setOpen(!open)} aria-label="Toggle navigation">{open ? <X/> : <Menu/>}</button>
      </div>
    </div>
  </header>
}

function ProductCard({ item, onSelect }) {
  const isApp = item.category === 'apps'
  const isEvent = item.category === 'events'
  const action = isApp ? 'Explore app' : isEvent ? 'View event' : 'View details'
  return <article className="product-card" onClick={() => onSelect(item)} tabIndex="0" onKeyDown={(e) => e.key === 'Enter' && onSelect(item)}>
    <div className="product-art">
      {item.image_url ? <img src={item.image_url} alt="" loading="lazy"/> : <div className="art-placeholder">{isApp ? <Smartphone/> : isEvent ? <Ticket/> : <BookOpen/>}</div>}
      {item.is_presale && <span className="product-tag">Presale</span>}
      {item.is_featured && <span className="featured-dot" aria-label="Featured">Featured</span>}
    </div>
    <div className="product-info">
      <span className="eyebrow">{categories.find(c => c.id === item.category)?.label || 'CCG WORLD'}</span>
      <h3>{item.name}</h3>
      <p>{item.short_description || item.description || 'An official CCG WORLD offering.'}</p>
      <div className="product-bottom">
        <strong>{item.payment_required ? money(item.price) : isApp ? 'Free access' : 'Free'}</strong>
        <button className="text-action" onClick={(e) => { e.stopPropagation(); onSelect(item) }}>{action}<ArrowUpRight size={15}/></button>
      </div>
    </div>
  </article>
}

function EmptyState({ configured, loading }) {
  return <div className="empty-state">
    <span className="empty-icon"><ShoppingBag size={25}/></span>
    <h3>{loading ? 'Preparing the store…' : 'Good things are on the way.'}</h3>
    <p>{loading ? 'Loading official CCG WORLD listings.' : configured ? 'There are no published listings in this collection yet. Please check back soon.' : 'The storefront is ready for its first official listings. Store data will appear here once the Supabase connection is configured.'}</p>
  </div>
}

function DetailModal({ item, onClose, onAdd }) {
  if (!item) return null
  return <div className="modal-backdrop" onMouseDown={onClose}>
    <section className="detail-modal" onMouseDown={e => e.stopPropagation()}>
      <button className="modal-close icon-button" onClick={onClose} aria-label="Close"><X/></button>
      <div className="detail-image">{item.image_url ? <img src={item.image_url} alt={item.name}/> : <BookOpen size={42}/>}</div>
      <div className="detail-copy">
        <span className="eyebrow">{categories.find(c => c.id === item.category)?.label || 'CCG WORLD'}</span>
        <h2>{item.name}</h2>
        <p>{item.description || item.short_description || 'An official offering from CCG WORLD.'}</p>
        <div className="detail-price">{item.payment_required ? money(item.price) : 'Free'}</div>
        {item.is_presale && <p className="notice">Presale listing. Availability and fulfilment details will be shown during checkout.</p>}
        <button className="button button-dark button-wide" onClick={() => onAdd(item)}>{item.category === 'apps' ? 'Open application details' : item.category === 'events' ? 'Continue to tickets' : 'Continue'}<ArrowRight size={17}/></button>
        <small className="muted">Secure checkout and ticket issuance will be enabled with the commerce backend.</small>
      </div>
    </section>
  </div>
}

function AdminPreview() {
  const [kind, setKind] = useState('publication')
  const [payment, setPayment] = useState(true)
  return <main className="admin-shell">
    <div className="admin-top"><Brand/><a className="back-link" href="/">Back to storefront <ArrowUpRight size={15}/></a></div>
    <div className="admin-heading"><span className="eyebrow">STORE MANAGEMENT</span><h1>Manage your store.</h1><p>Create and publish official applications, publications and event listings.</p></div>
    <div className="admin-layout">
      <aside className="admin-side"><span className="side-label">WORKSPACE</span><a className="side-active"><ShoppingBag size={17}/> Listings</a><a><CalendarDays size={17}/> Orders & events</a><a><Ticket size={17}/> Tickets & vouchers</a><a><ShieldCheck size={17}/> Moderators</a><a><Filter size={17}/> Inventory</a></aside>
      <section className="form-panel">
        <div className="panel-title"><div><span className="eyebrow">NEW LISTING</span><h2>Listing details</h2></div><span className="draft-pill">Draft</span></div>
        <label>Item name<input placeholder="e.g. Adult Sabbath School Lesson"/></label>
        <label>Image URL<input placeholder="https://example.com/image.jpg"/></label>
        <label>Description<textarea rows="4" placeholder="Tell customers what this item is about…"/></label>
        <label>Listing type<select value={kind} onChange={e => setKind(e.target.value)}><option value="app">Official application</option><option value="publication">Publication / physical item</option><option value="event">Event & tickets</option><option value="resource">Digital resource</option></select></label>
        <div className="two-fields"><label>Price (₦)<input type="number" min="0" placeholder="0.00"/></label><label>Available quantity<input type="number" min="0" placeholder="e.g. 500"/></label></div>
        <label className="toggle-row"><span><strong>Payment required</strong><small>Customers must pay to complete this purchase.</small></span><input type="checkbox" checked={payment} onChange={e => setPayment(e.target.checked)}/></label>
        {payment && <div className="inline-note">Payment collection will be connected to the verified Paystack checkout flow.</div>}
        {kind === 'publication' && <div className="conditional-box"><strong>Presale & fulfilment</strong><p>Presale dates, deposit/full-payment rules, voucher splitting and collection/delivery options will be configured here.</p></div>}
        {kind === 'event' && <div className="conditional-box"><strong>Event ticket settings</strong><p>Event date, ticket classes, per-order limits, attendee names and automatic individual QR tickets will be configured here.</p></div>}
        <button className="button button-dark button-wide" disabled>Save listing <ArrowRight size={17}/></button>
        <p className="muted small">Admin actions will become available after staff authentication and database policies are connected.</p>
      </section>
    </div>
  </main>
}

function App() {
  const [items, setItems] = useState([])
  const [active, setActive] = useState('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(null)
  const [cart, setCart] = useState([])
  const [loading, setLoading] = useState(true)
  const [mobileSearch, setMobileSearch] = useState(false)
  const isAdmin = window.location.pathname.startsWith('/admin')
  const isModerator = window.location.pathname.startsWith('/moderator')

  useEffect(() => {
    let alive = true
    async function load() {
      if (!isSupabaseConfigured) { setLoading(false); return }
      const { data, error } = await supabase.from('store_products').select('*').eq('status', 'published').order('is_featured', { ascending: false }).order('created_at', { ascending: false })
      if (alive) {
        if (!error && data) setItems(data)
        setLoading(false)
      }
    }
    load()
    return () => { alive = false }
  }, [])

  const filtered = useMemo(() => items.filter(item => (active === 'all' || item.category === active) && `${item.name} ${item.description || ''}`.toLowerCase().includes(query.toLowerCase())), [items, active, query])
  const addToCart = (item) => { setCart(old => [...old, item]); setSelected(null) }

  if (isAdmin || isModerator) return <AdminPreview />
  return <>
    <Header count={cart.length} onCart={() => document.getElementById('basket-note')?.scrollIntoView({ behavior: 'smooth' })}/>
    <main>
      <section className="hero">
        <div className="hero-grain"/>
        <div className="hero-content">
          <div className="hero-kicker"><span/> THE OFFICIAL CCG WORLD STORE</div>
          <h1>Faith, resources<br/><em>& everything in between.</em></h1>
          <p>Discover official applications, thoughtful publications and upcoming gatherings from the Christian Church of God Mission.</p>
          <a className="button button-light" href="#discover">Explore the store <ArrowDownRight size={17}/></a>
        </div>
        <div className="hero-aside"><span>01 / 03</span><div className="hero-line"/><span>OFFICIAL · PURPOSEFUL · CONNECTED</span></div>
        <div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/>
        <div className="hero-stamp"><Church size={22}/><span>CHRISTIAN CHURCH<br/>OF GOD MISSION</span></div>
      </section>
      <section className="intro-strip"><span>ONE PLACE FOR THE CCG WORLD COMMUNITY</span><span>APPLICATIONS <b>·</b> PUBLICATIONS <b>·</b> EVENTS</span></section>
      <section className="discover section-wrap" id="discover">
        <div className="section-heading"><div><span className="eyebrow">THE COLLECTION</span><h2>Explore what’s available.</h2><p>Official resources and experiences, brought together in one place.</p></div><div className="search-box"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search the store…"/>{query && <button onClick={() => setQuery('')}><X size={15}/></button>}</div></div>
        <div className="category-row">{categories.map(c => <button key={c.id} className={active === c.id ? 'category active' : 'category'} onClick={() => setActive(c.id)}>{c.label}</button>)}</div>
        {filtered.length ? <div className="product-grid">{filtered.map(item => <ProductCard key={item.id} item={item} onSelect={setSelected}/>)}</div> : <EmptyState configured={isSupabaseConfigured} loading={loading}/>}
      </section>
      <section className="feature-band" id="apps"><div className="feature-icon"><Smartphone size={27}/></div><div><span className="eyebrow">MADE FOR THE COMMUNITY</span><h2>Official CCG WORLD applications.</h2><p>Find the digital tools created to support worship, learning and connection across our community.</p></div><a href="#discover" className="round-link" aria-label="Explore applications"><ArrowUpRight/></a></section>
      <section className="event-band" id="events"><div><span className="eyebrow">GATHER WITH PURPOSE</span><h2>Be part of what’s next.</h2><p>Find upcoming CCG gatherings and secure your place through official event ticketing.</p></div><div className="event-art"><CalendarDays size={42}/><span>MEET · WORSHIP · GROW</span></div></section>
      <section className="newsletter section-wrap" id="publications"><div><span className="eyebrow">STAY IN THE KNOW</span><h2>New resources. Meaningful moments.</h2><p>Check back for new publications, presales and upcoming events.</p></div><a href="https://ccgworld.org" className="button button-outline">Visit CCG WORLD <ExternalLink size={15}/></a></section>
      {cart.length > 0 && <div className="basket-note" id="basket-note"><ShoppingBag size={17}/><span>{cart.length} item{cart.length === 1 ? '' : 's'} in your basket</span><button onClick={() => setCart([])}>Clear</button></div>}
    </main>
    <footer className="site-footer"><Brand light/><span>© {new Date().getFullYear()} Christian Church of God Mission. All rights reserved.</span><a href="https://ccgworld.org">CCG WORLD <ArrowUpRight size={14}/></a></footer>
    <DetailModal item={selected} onClose={() => setSelected(null)} onAdd={addToCart}/>
  </>
}

export default App
