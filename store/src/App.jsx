import { useEffect, useMemo, useRef, useState } from 'react'
import QRCode from 'qrcode'
import {
  ArrowDownRight, ArrowRight, ArrowUpRight, BookOpen, CalendarDays, Church,
  ExternalLink, Filter, LogOut, Menu, Search, ShieldCheck, ShoppingBag,
  Smartphone, Ticket, X, Plus, Pencil, Archive, RefreshCw, Mail, ReceiptText, Trash2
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
const slugify = (value) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const emptyForm = {
  name: '', image_url: '', short_description: '', description: '', category: 'publications',
  price: '', quantity_available: '', unlimited_stock: false, payment_required: true,
  is_featured: false, status: 'draft', sales_mode: 'regular', deposit_mode: '',
  deposit_value: '', fulfilment_options: ['collection'], destination_url: '',
  platform: '', event_starts_at: '', event_ends_at: '', venue: '', max_per_order: ''
}
const listingType = { apps: 'app', publications: 'physical', events: 'event', resources: 'digital' }

function Brand({ light = false }) {
  return <a className={`brand ${light ? 'brand-light' : ''}`} href="/" aria-label="CCG WORLD Store home">
    <img className="brand-logo" src="https://wsrv.nl/?url=i.supaimg.com%2F1739aa73-7db3-421e-bcc6-c1f2a1820361%2F34f6e7f4-a423-4072-8c40-ca1210509d0b.png&w=640&q=78&output=webp" alt="CCG WORLD Store logo" />
  </a>
}

function Header({ count, onCart }) {
  const [open, setOpen] = useState(false)
  return <header className="site-header"><div className="header-inner"><Brand/>
    <nav className={open ? 'nav nav-open' : 'nav'}>
      <a href="#discover" onClick={() => setOpen(false)}>Discover</a><a href="#apps" onClick={() => setOpen(false)}>Applications</a>
      <a href="#publications" onClick={() => setOpen(false)}>Publications</a><a href="#events" onClick={() => setOpen(false)}>Events</a><a href="/account" onClick={() => setOpen(false)}>My purchases</a>
    </nav>
    <div className="header-actions"><button className="icon-button cart-button" onClick={onCart} aria-label="Open basket"><ShoppingBag size={18}/>{count > 0 && <span>{count}</span>}</button>
      <button className="icon-button menu-button" onClick={() => setOpen(!open)} aria-label="Toggle navigation">{open ? <X/> : <Menu/>}</button></div>
  </div></header>
}

function ProductCard({ item, onSelect }) {
  const isApp = item.category === 'apps'
  const isEvent = item.category === 'events'
  const action = !item.payment_required ? (isApp ? 'Open app' : 'Open resource') : isApp ? 'Explore app' : isEvent ? 'View event' : 'View details'
  return <article className="product-card" onClick={() => onSelect(item)} tabIndex="0" onKeyDown={(e) => e.key === 'Enter' && onSelect(item)}>
    <div className="product-art">{item.image_url ? <img src={item.image_url} alt="" loading="lazy"/> : <div className="art-placeholder">{isApp ? <Smartphone/> : isEvent ? <Ticket/> : <BookOpen/>}</div>}
      {item.sales_mode === 'presale' && <span className="product-tag">Presale</span>}{item.is_featured && <span className="featured-dot">Featured</span>}</div>
    <div className="product-info"><span className="eyebrow">{categories.find(c => c.id === item.category)?.label || 'CCG WORLD'}</span>
      <h3>{item.name}</h3><p>{item.short_description || item.description || 'An official CCG WORLD offering.'}</p>
      <div className="product-bottom"><strong>{item.payment_required ? money(item.price) : isApp ? 'Free access' : 'Free'}</strong>
        <button className="text-action" onClick={(e) => { e.stopPropagation(); onSelect(item) }}>{action}<ArrowUpRight size={15}/></button></div>
    </div>
  </article>
}

function EmptyState({ configured, loading }) {
  return <div className="empty-state"><span className="empty-icon"><ShoppingBag size={25}/></span>
    <h3>{loading ? 'Preparing the store…' : 'Good things are on the way.'}</h3>
    <p>{loading ? 'Loading official CCG WORLD listings.' : configured ? 'There are no published listings in this collection yet. Please check back soon.' : 'The storefront is ready for its first official listings. Store data will appear here once the Supabase connection is configured.'}</p>
  </div>
}

function DetailModal({ item, onClose, onAdd }) {
  if (!item) return null
  return <div className="modal-backdrop" onMouseDown={onClose}><section className="detail-modal" onMouseDown={e => e.stopPropagation()}>
    <button className="modal-close icon-button" onClick={onClose} aria-label="Close"><X/></button>
    <div className="detail-image">{item.image_url ? <img src={item.image_url} alt={item.name}/> : <BookOpen size={42}/>}</div>
    <div className="detail-copy"><span className="eyebrow">{categories.find(c => c.id === item.category)?.label || 'CCG WORLD'}</span>
      <h2>{item.name}</h2><p>{item.description || item.short_description || 'An official offering from CCG WORLD.'}</p>
      <div className="detail-price">{item.payment_required ? money(item.price) : 'Free'}</div>
      {item.sales_mode === 'presale' && <p className="notice">Presale listing. Availability and fulfilment details will be shown during checkout.</p>}
      {item.payment_required ? <button className="button button-dark button-wide" onClick={() => onAdd(item)}>{item.category === 'apps' ? 'Add to basket' : item.category === 'events' ? 'Continue to tickets' : 'Continue to checkout'}<ArrowRight size={17}/></button> : <div><button className="button button-dark button-wide" disabled>{item.destination_url ? 'Opening destination…' : 'Access link not available'}</button><small className="muted">{item.destination_url ? 'This free listing opens its destination directly.' : 'This free listing has no destination URL yet. Please contact the Store administrator.'}</small></div>}
    </div>
  </section></div>
}


function BasketModal({ cart, onClose, onChangeQuantity, onRemove, onCheckout }) {
  if (!cart) return null
  const subtotal = cart.reduce((sum, line) => sum + Number(line.item.price || 0) * line.quantity, 0)
  return <div className="modal-backdrop basket-backdrop" onMouseDown={onClose}>
    <section className="basket-modal" onMouseDown={e => e.stopPropagation()}>
      <div className="basket-heading"><div><span className="eyebrow">YOUR SELECTION</span><h2>Your basket</h2><p>{cart.reduce((sum,line)=>sum+line.quantity,0)} item(s)</p></div><button className="icon-button" onClick={onClose} aria-label="Close basket"><X/></button></div>
      {cart.length === 0 ? <div className="basket-empty"><ShoppingBag size={28}/><h3>Your basket is empty.</h3><p>Explore the catalogue and add something to get started.</p><button className="button button-dark" onClick={onClose}>Continue browsing</button></div> :
        <>
          <div className="basket-lines">{cart.map(line => <article className="basket-line" key={line.item.id}>
            <div className="basket-line-image">{line.item.image_url ? <img src={line.item.image_url} alt=""/> : <BookOpen/>}</div>
            <div className="basket-line-copy"><strong>{line.item.name}</strong><span>{line.item.payment_required ? money(line.item.price) : 'Free'} each</span>
              <div className="quantity-control"><button onClick={()=>onChangeQuantity(line.item.id,line.quantity-1)} aria-label="Decrease quantity">−</button><span>{line.quantity}</span><button onClick={()=>onChangeQuantity(line.item.id,line.quantity+1)} aria-label="Increase quantity" disabled={(!line.item.unlimited_stock && line.item.quantity_available != null && line.quantity >= line.item.quantity_available) || (line.item.max_per_order != null && line.quantity >= line.item.max_per_order)}>+</button></div>
            </div>
            <div className="basket-line-end"><strong>{money(Number(line.item.price || 0)*line.quantity)}</strong><button onClick={()=>onRemove(line.item.id)}>Remove</button></div>
          </article>)}</div>
          <div className="basket-summary"><div><span>Subtotal</span><strong>{money(subtotal)}</strong></div><p>Delivery fees, if applicable, are calculated during checkout.</p>
            <button className="button button-dark button-wide" onClick={onCheckout}>Continue to checkout <ArrowRight size={16}/></button>
            <small>You will review your details before any payment is requested.</small>
          </div>
        </>}
    </section>
  </div>
}

function CheckoutModal({ cart, onClose }) {
  const [details, setDetails] = useState({ name: '', email: '', phone: '', notes: '', deliveryAddress: '', city: '', state: '' })
  const [fulfilment, setFulfilment] = useState({})
  const [voucherSplits, setVoucherSplits] = useState({})
  const [attendees, setAttendees] = useState({})
  const [error, setError] = useState('')
  const [review, setReview] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [idempotencyKey] = useState(() => crypto.randomUUID())
  const subtotal = cart.reduce((sum, line) => sum + Number(line.item.price || 0) * line.quantity, 0)
  const physical = cart.filter(line => line.item.category === 'publications')
  const events = cart.filter(line => line.item.category === 'events')
  const needsDelivery = physical.some(line => (fulfilment[line.item.id] || line.item.fulfilment_options?.[0] || 'collection') === 'delivery')
  const update = (key, value) => setDetails(old => ({ ...old, [key]: value }))
  const submit = (event) => {
    event.preventDefault()
    setError('')
    if (!details.name.trim() || !details.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(details.email)) { setError('Enter your name and a valid email address.'); return }
    if (needsDelivery && (!details.deliveryAddress.trim() || !details.city.trim() || !details.state.trim())) { setError('Please complete your delivery address.'); return }
    for (const line of physical) {
      const split = (voucherSplits[line.item.id] || '').split(',').map(v => Number(v.trim())).filter(v => Number.isInteger(v) && v > 0)
      if (voucherSplits[line.item.id]?.trim() && (split.length === 0 || split.reduce((a,b)=>a+b,0) !== line.quantity)) { setError('Voucher quantities must be positive whole numbers that add up to the item quantity.'); return }
    }
    setReview(true)
  }
  const startPayment = async () => {
    if (!supabase || submitting) return
    setSubmitting(true)
    setError('')
    const payload = {
      customer: { name: details.name.trim(), email: details.email.trim(), phone: details.phone.trim() || null },
      notes: details.notes.trim() || null,
      delivery_address: needsDelivery ? {
        street: details.deliveryAddress.trim(), city: details.city.trim(), state: details.state.trim(), country: 'Nigeria'
      } : null,
      items: cart.map(line => {
        const item = line.item
        const fulfilment_method = item.category === 'events' ? 'event_admission'
          : ['apps', 'resources'].includes(item.category) ? 'digital'
          : (fulfilment[item.id] || item.fulfilment_options?.[0] || 'collection')
        const splitText = voucherSplits[item.id] || ''
        const voucher_split = fulfilment_method === 'collection' && splitText.trim()
          ? splitText.split(',').map(value => Number(value.trim())) : []
        const attendee_names = item.category === 'events'
          ? (attendees[item.id] || '').split(/\r?\n/).map(value => value.trim()).filter(Boolean) : []
        return { product_id: item.id, quantity: line.quantity, fulfilment_method, voucher_split, attendee_names }
      })
    }
    try {
      const response = await fetch('/api/store?action=checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-idempotency-key': idempotencyKey },
        body: JSON.stringify(payload)
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data?.error || 'Secure checkout could not be started.')
      if (!data?.authorization_url) throw new Error(data?.error || 'The payment provider did not return a checkout link.')
      window.location.assign(data.authorization_url)
    } catch (err) {
      setError(err.message || 'Something went wrong while starting payment.')
      setSubmitting(false)
    }
  }

  return <div className="modal-backdrop checkout-backdrop" onMouseDown={onClose}><section className="checkout-modal" onMouseDown={e=>e.stopPropagation()}>
    <div className="checkout-heading"><div><span className="eyebrow">ORDER DETAILS</span><h2>Checkout</h2><p>Tell us where to send your order confirmation.</p></div><button className="icon-button" onClick={onClose} aria-label="Close checkout"><X/></button></div>
    {review ? <div className="checkout-review">
      <div className="checkout-success-icon"><ShieldCheck size={27}/></div><h3>Review your order</h3><p>Your details are ready. Continue to secure payment to confirm your order and reserve available stock.</p>
      <div className="checkout-review-card"><div><span>Customer</span><strong>{details.name}</strong></div><div><span>Email</span><strong>{details.email}</strong></div><div><span>Items</span><strong>{cart.reduce((sum,line)=>sum+line.quantity,0)}</strong></div><div><span>Estimated subtotal</span><strong>{money(subtotal)}</strong></div></div>
      {error && <p className="checkout-error" role="alert">{error}</p>}<button className="button button-dark button-wide" onClick={startPayment} disabled={submitting}>{submitting ? 'Preparing secure payment…' : 'Continue to secure payment'} <ArrowRight size={16}/></button><button className="checkout-back" onClick={()=>setReview(false)} disabled={submitting}>Edit details</button><button className="checkout-back" onClick={onClose} disabled={submitting}>Return to basket</button>
    </div> : <form className="checkout-form" onSubmit={submit}>
      <div className="checkout-section"><h3>Contact information</h3><div className="checkout-fields">
        <label>Full name<input required value={details.name} onChange={e=>update('name',e.target.value)} placeholder="Your full name"/></label>
        <label>Email address<input required type="email" value={details.email} onChange={e=>update('email',e.target.value)} placeholder="you@example.com"/></label>
        <label>Phone number <span>(optional)</span><input type="tel" value={details.phone} onChange={e=>update('phone',e.target.value)} placeholder="+234…"/></label>
      </div></div>
      {physical.length > 0 && <div className="checkout-section"><h3>Collection or delivery</h3>{physical.map(line=><div className="checkout-product" key={line.item.id}><strong>{line.item.name} <span>× {line.quantity}</span></strong>
        <label>Fulfilment method<select value={fulfilment[line.item.id] || line.item.fulfilment_options?.[0] || 'collection'} onChange={e=>setFulfilment(old=>({...old,[line.item.id]:e.target.value}))}>{(line.item.fulfilment_options?.length ? line.item.fulfilment_options : ['collection']).map(v=><option key={v} value={v}>{v === 'delivery' ? 'Delivery' : 'Collection'}</option>)}</select></label>
        {(fulfilment[line.item.id] || line.item.fulfilment_options?.[0] || 'collection') === 'collection' && line.quantity > 1 && <label>Split collection vouchers <span>(optional)</span><input value={voucherSplits[line.item.id] || ''} onChange={e=>setVoucherSplits(old=>({...old,[line.item.id]:e.target.value}))} placeholder={`Default: one voucher for all ${line.quantity}. Or enter e.g. 2, 2`}/><small>Leave blank for one voucher covering all {line.quantity}. To split, enter quantities separated by commas; they must add up to {line.quantity}.</small></label>}
      </div>)}
      {needsDelivery && <div className="checkout-fields delivery-fields"><label className="field-full">Street address<input required value={details.deliveryAddress} onChange={e=>update('deliveryAddress',e.target.value)} placeholder="House number and street"/></label><label>City<input required value={details.city} onChange={e=>update('city',e.target.value)}/></label><label>State<input required value={details.state} onChange={e=>update('state',e.target.value)}/></label></div>}</div>}
      {events.length > 0 && <div className="checkout-section"><h3>Event tickets</h3>{events.map(line=><label className="checkout-product" key={line.item.id}>{line.item.name} <span>· {line.quantity} ticket(s)</span><textarea rows="2" value={attendees[line.item.id] || ''} onChange={e=>setAttendees(old=>({...old,[line.item.id]:e.target.value}))} placeholder="Optional: enter one attendee name per line. Leave blank to use your name for all tickets."/><small>One ticket will be prepared for each quantity purchased.</small></label>)}</div>}
      <div className="checkout-section"><h3>Order note <span>(optional)</span></h3><textarea rows="2" value={details.notes} onChange={e=>update('notes',e.target.value)} placeholder="Anything we should know about this order?"/></div>
      {error && <p className="checkout-error" role="alert">{error}</p>}
      <div className="checkout-total"><span>Estimated subtotal</span><strong>{money(subtotal)}</strong></div>
      <button className="button button-dark button-wide" type="submit">Review order details <ArrowRight size={16}/></button>
      <small className="checkout-disclaimer">No payment is taken until you continue to Paystack. Stock is reserved for a limited checkout period once secure payment begins.</small>
    </form>}
  </section></div>
}


function OrdersWorkspace({ session, access }) {
  const [orders,setOrders]=useState([])
  const [loading,setLoading]=useState(true)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [filter,setFilter]=useState('all')
  const [busy,setBusy]=useState('')
  const load=async()=>{
    setLoading(true);setError('')
    const {data:rows,error:orderError}=await supabase.from('store_orders').select('*').order('created_at',{ascending:false}).limit(150)
    if(orderError){setError(orderError.message);setLoading(false);return}
    const ids=(rows||[]).map(row=>row.id)
    if(!ids.length){setOrders([]);setLoading(false);return}
    const [items,receipts,payments]=await Promise.all([
      supabase.from('store_order_items').select('order_id,item_name_snapshot,quantity,unit_price,line_total,fulfilment_method,attendee_names').in('order_id',ids),
      supabase.from('store_receipts').select('order_id,receipt_number,issued_at').in('order_id',ids),
      supabase.from('store_payments').select('order_id,amount,status,payment_kind,created_at').in('order_id',ids)
    ])
    const failed=[items,receipts,payments].find(result=>result.error)
    if(failed){setError(failed.error.message);setLoading(false);return}
    setOrders((rows||[]).map(order=>({...order,
      items:(items.data||[]).filter(item=>item.order_id===order.id),
      receipts:(receipts.data||[]).filter(receipt=>receipt.order_id===order.id),
      payments:(payments.data||[]).filter(payment=>payment.order_id===order.id)
    })))
    setLoading(false)
  }
  useEffect(()=>{load()},[])
  const updateStatus=async(order,status)=>{
    setBusy(order.id);setError('');setNotice('')
    const {data,error:saveError}=await supabase.rpc('store_admin_update_order_fulfilment',{p_order_id:order.id,p_status:status})
    if(saveError)setError(saveError.message)
    else{setOrders(old=>old.map(row=>row.id===order.id?{...row,fulfilment_status:data.fulfilment_status}:row));setNotice('Fulfilment status updated for '+order.order_reference+'.')}
    setBusy('')
  }
  const visible=orders.filter(order=>filter==='all'||(filter==='events'?(order.items||[]).some(item=>item.fulfilment_method==='event_admission'):filter==='unpaid'?['pending','deposit_paid','partially_paid'].includes(order.payment_status):order.fulfilment_status===filter))
  return <div className="workspace-content">
    <div className="workspace-toolbar"><div><span className="eyebrow">SALES & FULFILMENT</span><h2>Orders & events</h2><p>Review customer purchases, payment records and fulfilment progress.</p></div><button className="button button-outline" onClick={load} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
    {notice&&<p className="account-message">{notice}</p>}{error&&<p className="form-error">{error}</p>}
    <div className="listing-filters">{[['all','All orders'],['unpaid','Awaiting balance'],['events','Event orders'],['pending','Pending fulfilment'],['processing','Processing'],['fulfilled','Fulfilled']].map(([key,label])=><button key={key} className={filter===key?'category active':'category'} onClick={()=>setFilter(key)}>{label}</button>)}</div>
    {loading?<div className="empty-state">Loading orders…</div>:visible.length===0?<div className="empty-state"><ReceiptText size={25}/><h3>No orders in this view.</h3><p>Orders will appear here as customers complete checkout.</p></div>:
      <div className="workspace-orders">{visible.map(order=><article className="workspace-order" key={order.id}>
        <div className="workspace-order-head"><div><span className="eyebrow">{order.order_reference}</span><h3>{order.customer_name}</h3><p>{order.customer_email}{order.customer_phone?' · '+order.customer_phone:''}</p><small>{new Date(order.created_at).toLocaleString('en-NG')}</small></div><span className={'order-status status-'+order.payment_status}>{order.payment_status.replace('_',' ')}</span></div>
        <div className="workspace-order-summary"><div><span>Total</span><strong>{money(order.total_amount)}</strong></div><div><span>Paid</span><strong>{money(order.amount_paid)}</strong></div><div><span>Balance</span><strong>{money(order.balance_due)}</strong></div></div>
        <div className="workspace-order-items">{(order.items||[]).map((item,i)=><div key={i}><strong>{item.item_name_snapshot}</strong><span>× {item.quantity} · {item.fulfilment_method||'Not specified'}</span></div>)}</div>
        <div className="workspace-order-foot"><div><span>Receipt</span><strong>{order.receipts?.[0]?.receipt_number||'Not issued'}</strong></div><label>Fulfilment status<select disabled={!access.admin||busy===order.id||order.payment_status!=='paid'} value={order.fulfilment_status} onChange={e=>updateStatus(order,e.target.value)}>{['pending','processing','partially_fulfilled','fulfilled','cancelled'].map(value=><option key={value} value={value}>{value.replace('_',' ')}</option>)}</select></label></div>
      </article>)}</div>}
  </div>
}

function ModeratorsWorkspace({ session, products, access }) {
  const [staff,setStaff]=useState([])
  const [email,setEmail]=useState('')
  const [scope,setScope]=useState('all')
  const [productId,setProductId]=useState('')
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState(false)
  const [notice,setNotice]=useState('')
  const [error,setError]=useState('')
  const canManage=access.role==='super_admin'
  const load=async()=>{
    setLoading(true);setError('')
    const {data,error:staffError}=await supabase.from('store_staff').select('user_id,role,is_active,created_at').eq('role','moderator').order('created_at',{ascending:false})
    if(staffError){setError(staffError.message);setLoading(false);return}
    const ids=(staff||[]).map(row=>row.user_id)
    if(!ids.length){setStaff([]);setLoading(false);return}
    const [profiles,assignments]=await Promise.all([
      supabase.from('profiles').select('id,email,full_name,display_name').in('id',ids),
      supabase.from('store_moderator_assignments').select('moderator_id,scope_type,product_id').in('moderator_id',ids)
    ])
    const failed=[profiles,assignments].find(result=>result.error)
    if(failed){setError(failed.error.message);setLoading(false);return}
    setStaff(staff.map(row=>({...row,profile:(profiles.data||[]).find(p=>p.id===row.user_id),assignments:(assignments.data||[]).filter(a=>a.moderator_id===row.user_id)})))
    setLoading(false)
  }
  useEffect(()=>{load()},[])
  const add=async(event)=>{
    event.preventDefault()
    if(!canManage){setError('Only a Store super administrator can manage moderator accounts.');return}
    if(scope!=='all'&&!productId){setError('Choose a product or event for this assignment.');return}
    setSaving(true);setError('');setNotice('')
    const {data:user,error:userError}=await supabase.from('profiles').select('id,email,role').eq('email',email.trim().toLowerCase()).maybeSingle()
    if(userError||!user){setError(userError?.message||'No CCG WORLD account was found with that email. The person must register or sign in to CCG WORLD first.');setSaving(false);return}
    if(user.id===session.user.id){setError('You cannot assign yourself as a moderator.');setSaving(false);return}
    if(['admin','super_admin'].includes(user.role)){setError('This account already has CCG WORLD administrator privileges and cannot be converted into a Store moderator.');setSaving(false);return}
    const {data:existingStaff,error:existingError}=await supabase.from('store_staff').select('role').eq('user_id',user.id).maybeSingle()
    if(existingError){setError(existingError.message);setSaving(false);return}
    if(existingStaff&&existingStaff.role!=='moderator'){setError('This account already has a different Store staff role. Its privileges have not been changed.');setSaving(false);return}
    const {error:staffError}=await supabase.from('store_staff').upsert({user_id:user.id,role:'moderator',is_active:true,updated_at:new Date().toISOString()},{onConflict:'user_id'})
    if(staffError){setError(staffError.message);setSaving(false);return}
    const {error:clearError}=await supabase.from('store_moderator_assignments').delete().eq('moderator_id',user.id)
    if(clearError){setError(clearError.message);setSaving(false);return}
    const assignment={moderator_id:user.id,scope_type:scope,product_id:scope==='all'?null:productId,created_by:session.user.id}
    const {error:assignmentError}=await supabase.from('store_moderator_assignments').insert(assignment)
    if(assignmentError)setError(assignmentError.message)
    else{setNotice('Moderator access saved for '+email.trim()+'.');setEmail('');await load()}
    setSaving(false)
  }
  const remove=async(row)=>{
    if(!canManage||!window.confirm('Remove Store moderator access for '+(row.profile?.email||row.user_id)+'?'))return
    setSaving(true);setError('');setNotice('')
    const {error:assignmentError}=await supabase.from('store_moderator_assignments').delete().eq('moderator_id',row.user_id)
    const {error:staffError}=assignmentError?{error:assignmentError}:await supabase.from('store_staff').delete().eq('user_id',row.user_id).eq('role','moderator')
    if(staffError)setError(staffError.message)
    else{setNotice('Moderator access removed.');await load()}
    setSaving(false)
  }
  return <div className="workspace-content">
    <div className="workspace-toolbar"><div><span className="eyebrow">ACCESS CONTROL</span><h2>Moderators</h2><p>Assign ticket and voucher verification access to existing CCG WORLD accounts.</p></div><button className="button button-outline" onClick={load} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
    {notice&&<p className="account-message">{notice}</p>}{error&&<p className="form-error">{error}</p>}
    {canManage?<form className="moderator-form" onSubmit={add}><h3>Assign a moderator</h3><label>CCG WORLD account email<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="person@example.com"/></label><div className="two-fields"><label>Verification scope<select value={scope} onChange={e=>setScope(e.target.value)}><option value="all">All products and events</option><option value="product">Specific product</option><option value="event">Specific event</option></select></label>{scope!=='all'&&<label>Product / event<select required value={productId} onChange={e=>setProductId(e.target.value)}><option value="">Choose listing</option>{products.filter(p=>p.category==='events'||scope==='product').map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}</div><button className="button button-dark" disabled={saving}>{saving?'Saving…':'Assign moderator'} <Plus size={15}/></button></form>:<p className="workspace-permission">Moderator access can only be managed by a Store super administrator. You can still review the current assignments below.</p>}
    {loading?<div className="empty-state">Loading moderators…</div>:staff.length===0?<div className="empty-state"><ShieldCheck size={25}/><h3>No moderators assigned.</h3><p>Assign a CCG WORLD account to begin ticket and voucher verification.</p></div>:<div className="moderator-list">{staff.map(row=><article className="moderator-row" key={row.user_id}><div><strong>{row.profile?.full_name||row.profile?.display_name||row.profile?.email||row.user_id}</strong><span>{row.profile?.email||row.user_id}</span><small>{row.is_active?'Active':'Inactive'} · {(row.assignments||[]).map(a=>a.scope_type==='all'?'All products':products.find(p=>p.id===a.product_id)?.name||'Assigned product').join(', ')||'No scope assigned'}</small></div>{canManage&&<button className="button button-outline" disabled={saving} onClick={()=>remove(row)}>Remove access</button>}</article>)}</div>}
  </div>
}

function AdminDashboard() {
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [access, setAccess] = useState({ allowed: false, admin: false, role: '' })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [products, setProducts] = useState([])
  const [loadingProducts, setLoadingProducts] = useState(false)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [showForm, setShowForm] = useState(false)
  const [filter, setFilter] = useState('all')
  const [activeWorkspace, setActiveWorkspace] = useState('listings')

  useEffect(() => {
    if (!supabase) { setAuthLoading(false); return }
    let active = true
    supabase.auth.getSession().then(({ data }) => { if (active) setSession(data.session) })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => { if (active) setSession(next) })
    return () => { active = false; listener.subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    let active = true
    async function checkAccess() {
      if (!session?.user) { setAccess({ allowed: false, admin: false, role: '' }); setAuthLoading(false); return }
      setAuthLoading(true)
      const userId = session.user.id
      const [profileResult, staffResult] = await Promise.all([
        supabase.from('profiles').select('role,suspended').eq('id', userId).maybeSingle(),
        supabase.from('store_staff').select('role,is_active').eq('user_id', userId).maybeSingle()
      ])
      if (!active) return
      const profileRole = profileResult.data?.suspended ? '' : profileResult.data?.role || ''
      const staffRole = staffResult.data?.is_active ? staffResult.data.role : ''
      const role = ['super_admin', 'admin'].includes(profileRole) ? profileRole : staffRole
      const allowed = ['super_admin', 'admin', 'store_admin', 'moderator'].includes(role)
      setAccess({ allowed, admin: ['super_admin', 'admin', 'store_admin'].includes(role), role })
      setAuthLoading(false)
    }
    checkAccess()
    return () => { active = false }
  }, [session])

  const loadProducts = async () => {
    if (!supabase) return
    setLoadingProducts(true)
    const { data, error } = await supabase.from('store_products').select('*').order('created_at', { ascending: false })
    if (error) setNotice(error.message)
    else setProducts(data || [])
    setLoadingProducts(false)
  }

  useEffect(() => { if (access.allowed) loadProducts() }, [access.allowed])

  const updateForm = (key, value) => setForm(old => ({ ...old, [key]: value }))
  const beginNew = () => { setEditingId(null); setForm(emptyForm); setShowForm(true); setNotice('') }
  const beginEdit = (item) => {
    setEditingId(item.id)
    setForm({ ...emptyForm, ...item, price: item.price ?? '', quantity_available: item.quantity_available ?? '',
      deposit_value: item.deposit_value ?? '', max_per_order: item.max_per_order ?? '',
      deposit_mode: item.deposit_mode || '', fulfilment_options: item.fulfilment_options || [],
      event_starts_at: item.event_starts_at ? item.event_starts_at.slice(0,16) : '',
      event_ends_at: item.event_ends_at ? item.event_ends_at.slice(0,16) : '' })
    setShowForm(true); setNotice('')
  }

  const saveProduct = async (event) => {
    event.preventDefault()
    if (!access.admin) return
    if (!form.name.trim()) { setNotice('Please enter an item name.'); return }
    if (form.payment_required && Number(form.price) < 0) { setNotice('Price cannot be negative.'); return }
    if (form.deposit_mode && !form.payment_required) { setNotice('Deposit payment requires payment to be enabled.'); return }
    if (form.deposit_mode && !(Number(form.deposit_value) > 0)) { setNotice('Enter a deposit value greater than zero.'); return }
    if (form.deposit_mode === 'percentage' && Number(form.deposit_value) > 100) { setNotice('A percentage deposit cannot exceed 100%.'); return }
    if (form.deposit_mode === 'fixed' && Number(form.deposit_value) > Number(form.price)) { setNotice('The fixed deposit cannot exceed the full item price.'); return }
    setSaving(true); setNotice('')
    const payload = {
      name: form.name.trim(), slug: editingId ? (products.find(item => item.id === editingId)?.slug || slugify(form.name)) : slugify(form.name) + '-' + Math.random().toString(36).slice(2,7),
      image_url: form.image_url.trim() || null, short_description: form.short_description.trim() || null,
      description: form.description.trim() || null, category: form.category, listing_type: listingType[form.category],
      price: form.payment_required ? Number(form.price || 0) : 0, payment_required: form.payment_required,
      quantity_available: form.unlimited_stock || form.quantity_available === '' ? null : Number(form.quantity_available),
      unlimited_stock: form.unlimited_stock, is_featured: form.is_featured, status: form.status,
      sales_mode: form.sales_mode, deposit_mode: form.deposit_mode || null,
      deposit_value: form.deposit_mode ? Number(form.deposit_value || 0) : null,
      fulfilment_options: form.category === 'publications' ? form.fulfilment_options : [],
      destination_url: form.category === 'apps' || form.category === 'resources' ? (form.destination_url.trim() || null) : null,
      platform: form.category === 'apps' ? (form.platform || null) : null,
      event_starts_at: form.category === 'events' && form.event_starts_at ? new Date(form.event_starts_at).toISOString() : null,
      event_ends_at: form.category === 'events' && form.event_ends_at ? new Date(form.event_ends_at).toISOString() : null,
      venue: form.category === 'events' ? (form.venue.trim() || null) : null,
      max_per_order: form.max_per_order === '' ? null : Number(form.max_per_order),
      updated_at: new Date().toISOString(),
      ...(!editingId ? { created_by: session.user.id } : {})
    }
    const result = editingId
      ? await supabase.from('store_products').update(payload).eq('id', editingId).select().single()
      : await supabase.from('store_products').insert(payload).select().single()
    if (result.error) setNotice(result.error.message)
    else { setNotice(editingId ? 'Listing updated.' : 'Listing created.'); setShowForm(false); setEditingId(null); setForm(emptyForm); await loadProducts() }
    setSaving(false)
  }

  const archiveProduct = async (item) => {
    if (!access.admin || !window.confirm(`Archive “${item.name}”? It will no longer appear in the public store.`)) return
    const { error } = await supabase.from('store_products').update({ status: 'archived', updated_at: new Date().toISOString() }).eq('id', item.id)
    setNotice(error ? error.message : 'Listing archived.')
    if (!error) loadProducts()
  }

  const deleteProduct = async (item) => {
    if (!access.admin || !window.confirm(`Permanently delete “${item.name}”? This cannot be undone.`)) return
    setNotice('')
    const linked = await supabase.from('store_order_items').select('id').eq('product_id', item.id).limit(1)
    if (linked.error) { setNotice(linked.error.message); return }
    if (linked.data?.length) {
      setNotice('This item is linked to existing purchases and cannot be permanently deleted without damaging order history. Archive it instead.')
      return
    }
    const { error } = await supabase.from('store_products').delete().eq('id', item.id)
    setNotice(error ? error.message : 'Listing permanently deleted.')
    if (!error) await loadProducts()
  }

  const signIn = async (event) => {
    event.preventDefault(); setAuthError('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) setAuthError(error.message)
  }

  const visibleProducts = products.filter(item => filter === 'all' || item.status === filter)

  if (!isSupabaseConfigured) return <AdminFrame><div className="form-panel"><h2>Store connection required</h2><p>Configure the Store Supabase URL and publishable/anon key in the Vercel project environment before signing in.</p></div></AdminFrame>
  if (authLoading) return <AdminFrame><div className="form-panel"><p>Checking your CCG WORLD account…</p></div></AdminFrame>
  if (!session) return <AdminFrame><div className="form-panel auth-panel"><span className="eyebrow">CCG WORLD ACCOUNT</span><h2>Sign in to Store Management</h2><p>Use your existing CCG WORLD account. No separate Store account is required.</p>
    <form onSubmit={signIn}><label>Email address<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com"/></label>
      <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="Your account password"/></label>
      {authError && <p className="form-error">{authError}</p>}<button className="button button-dark button-wide" type="submit">Sign in <ArrowRight size={17}/></button></form>
  </div></AdminFrame>
  if (!access.allowed) return <AdminFrame><div className="form-panel"><span className="eyebrow">ACCESS RESTRICTED</span><h2>This account is not assigned to Store Management.</h2><p>Sign in with an existing CCG WORLD administrator account, or ask a Store super administrator to assign moderator access.</p>
    <button className="button button-outline" onClick={() => supabase.auth.signOut()}>Sign out <LogOut size={16}/></button></div></AdminFrame>

  return <AdminFrame><div className="admin-heading"><span className="eyebrow">STORE MANAGEMENT · {access.role.replace('_',' ').toUpperCase()}</span><h1>Manage your store.</h1><p>Create, edit and publish official applications, publications and event listings.</p></div>
    <div className="admin-layout"><aside className="admin-side"><span className="side-label">WORKSPACE</span>
        {[
          { id: 'listings', label: 'Listings', icon: ShoppingBag },
          { id: 'orders', label: 'Orders & events', icon: CalendarDays },
          { id: 'tickets', label: 'Tickets & vouchers', icon: Ticket },
          { id: 'moderators', label: 'Moderators', icon: ShieldCheck },
          { id: 'inventory', label: 'Inventory', icon: Filter }
        ].map(({ id, label, icon: Icon }) => <button key={id} type="button" className={activeWorkspace === id ? 'side-active' : ''} onClick={() => setActiveWorkspace(id)}><Icon size={17}/>{label}</button>)}
      </aside>
      {activeWorkspace === 'listings' ? <section className="admin-main">
        <div className="admin-toolbar"><div><span className="eyebrow">CATALOGUE</span><h2>Product listings</h2><p>{products.length} listing{products.length === 1 ? '' : 's'} in your catalogue</p></div>
          <div className="toolbar-actions"><button className="icon-button" onClick={loadProducts} title="Refresh"><RefreshCw size={17}/></button>{access.admin && <button className="button button-dark" onClick={beginNew}><Plus size={16}/> New listing</button>}</div>
        </div>
        {notice && <div className="admin-notice" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss"><X size={15}/></button></div>}
        <div className="listing-filters">{['all','published','draft','archived','sold_out'].map(value => <button key={value} className={filter === value ? 'category active' : 'category'} onClick={() => setFilter(value)}>{value === 'all' ? 'All' : value.replace('_',' ')}</button>)}</div>
        {loadingProducts ? <div className="empty-state">Loading listings…</div> : visibleProducts.length === 0 ? <div className="empty-state"><span className="empty-icon"><ShoppingBag size={25}/></span><h3>No listings here yet.</h3><p>Create your first official CCG WORLD listing to begin building the catalogue.</p></div> :
          <div className="admin-listings">{visibleProducts.map(item => <article className="admin-listing" key={item.id}>
            <div className="admin-listing-image">{item.image_url ? <img src={item.image_url} alt=""/> : <BookOpen size={23}/>}</div>
            <div className="admin-listing-copy"><span className="eyebrow">{item.category} · {item.status.replace('_',' ')}</span><h3>{item.name}</h3><p>{item.payment_required ? money(item.price) : 'Free'} · {item.unlimited_stock ? 'Unlimited stock' : item.quantity_available == null ? 'Stock not limited' : `${item.quantity_available} available`}</p></div>
            {access.admin && <div className="admin-listing-actions"><button className="icon-button" onClick={() => beginEdit(item)} title="Edit listing"><Pencil size={16}/></button><button className="icon-button" onClick={() => archiveProduct(item)} title="Archive listing"><Archive size={16}/></button><button className="icon-button delete-listing" onClick={() => deleteProduct(item)} title="Delete listing"><Trash2 size={16}/></button></div>}
          </article>)}</div>}
      </section> : activeWorkspace === 'orders' ? <section className="admin-main"><OrdersWorkspace session={session} access={access}/></section>
        : activeWorkspace === 'moderators' ? <section className="admin-main"><ModeratorsWorkspace session={session} products={products} access={access}/></section>
        : <section className="admin-main workspace-placeholder">
          <span className="eyebrow">WORKSPACE</span><h2>{activeWorkspace === 'tickets' ? 'Tickets & vouchers' : 'Inventory'}</h2>
          {activeWorkspace === 'tickets'
            ? <><p>Ticket and collection-voucher verification is available in the dedicated moderator workspace.</p><a className="button button-dark" href="/moderator">Open ticket & voucher verification <ArrowRight size={16}/></a></>
            : <><p>Current catalogue stock levels.</p><div className="admin-listings">{products.map(item => <article className="admin-listing" key={item.id}><div className="admin-listing-copy"><h3>{item.name}</h3><p>{item.unlimited_stock ? 'Unlimited stock' : item.quantity_available == null ? 'Stock not limited' : `${item.quantity_available} available`} · {item.status.replace('_',' ')}</p></div></article>)}</div></>}
        </section>}
    </div>
    {showForm && <div className="modal-backdrop admin-modal-backdrop" onMouseDown={() => !saving && setShowForm(false)}><section className="admin-editor" onMouseDown={e => e.stopPropagation()}>
      <div className="editor-heading"><div><span className="eyebrow">{editingId ? 'EDIT LISTING' : 'NEW LISTING'}</span><h2>{editingId ? 'Update listing' : 'Create a listing'}</h2></div><button className="icon-button" onClick={() => setShowForm(false)} disabled={saving}><X/></button></div>
      <form className="form-panel editor-form" onSubmit={saveProduct}>
        <label>Item name<input required value={form.name} onChange={e => updateForm('name',e.target.value)} placeholder="e.g. Adult Sabbath School Lesson"/></label>
        <label>Image URL<input type="url" value={form.image_url || ''} onChange={e => updateForm('image_url',e.target.value)} placeholder="https://example.com/image.jpg"/></label>
        <label>Short description<input value={form.short_description || ''} onChange={e => updateForm('short_description',e.target.value)} maxLength={180} placeholder="A short introduction for the catalogue"/></label>
        <label>Full description<textarea rows="4" value={form.description || ''} onChange={e => updateForm('description',e.target.value)} placeholder="Describe this official CCG WORLD item…"/></label>
        <div className="two-fields"><label>Category<select value={form.category} onChange={e => updateForm('category',e.target.value)}><option value="apps">Official application</option><option value="publications">Publication / physical item</option><option value="events">Event & tickets</option><option value="resources">Digital resource</option></select></label>
          <label>Listing status<select value={form.status} onChange={e => updateForm('status',e.target.value)}><option value="draft">Save as draft</option><option value="published">Publish now</option><option value="archived">Archived</option></select></label></div>
        <div className="two-fields"><label>Price (₦)<input type="number" min="0" step="0.01" value={form.price} disabled={!form.payment_required} onChange={e => updateForm('price',e.target.value)} placeholder="0"/></label>
          <label>Maximum per order<input type="number" min="1" value={form.max_per_order} onChange={e => updateForm('max_per_order',e.target.value)} placeholder="No limit"/></label></div>
        <label className="toggle-row"><span><strong>Payment required</strong><small>Customers must pay to complete this purchase.</small></span><input type="checkbox" checked={form.payment_required} onChange={e => updateForm('payment_required',e.target.checked)}/></label>
        <label className="toggle-row"><span><strong>Unlimited stock</strong><small>Turn off to manage the available quantity.</small></span><input type="checkbox" checked={form.unlimited_stock} onChange={e => updateForm('unlimited_stock',e.target.checked)}/></label>
        {!form.unlimited_stock && <label>Available quantity<input type="number" min="0" value={form.quantity_available} onChange={e => updateForm('quantity_available',e.target.value)} placeholder="Enter available quantity"/></label>}
        <label className="toggle-row"><span><strong>Feature this listing</strong><small>Give this item priority in the public catalogue.</small></span><input type="checkbox" checked={form.is_featured} onChange={e => updateForm('is_featured',e.target.checked)}/></label>
        <label className="toggle-row"><span><strong>Presale listing</strong><small>Mark this product as available for presale.</small></span><input type="checkbox" checked={form.sales_mode === 'presale'} onChange={e => updateForm('sales_mode',e.target.checked ? 'presale' : 'regular')}/></label>
        {form.sales_mode === 'presale' && <div className="conditional-box"><strong>Presale payment arrangement</strong><p>Deposit configuration is stored with the listing. The secure checkout flow will calculate and collect the selected payment amount.</p>
          <label>Deposit type<select value={form.deposit_mode} onChange={e => updateForm('deposit_mode',e.target.value)}><option value="">Full payment only</option><option value="fixed">Fixed deposit (₦)</option><option value="percentage">Percentage deposit (%)</option></select></label>
          {form.deposit_mode && <label>Deposit value<input type="number" min="0.01" step="0.01" value={form.deposit_value} onChange={e => updateForm('deposit_value',e.target.value)} placeholder={form.deposit_mode === 'percentage' ? 'e.g. 40' : 'e.g. 5000'}/></label>}
        </div>}
        {form.category === 'publications' && <div className="conditional-box"><strong>Fulfilment options</strong><p>Choose how customers can receive this physical item.</p>
          {['collection','delivery'].map(option => <label className="check-option" key={option}><input type="checkbox" checked={form.fulfilment_options.includes(option)} onChange={e => updateForm('fulfilment_options',e.target.checked ? [...form.fulfilment_options,option] : form.fulfilment_options.filter(x => x !== option))}/>{option === 'collection' ? 'Collection' : 'Delivery'}</label>)}
        </div>}
        {(form.category === 'apps' || form.category === 'resources' || !form.payment_required) && <><label>{form.payment_required ? 'Destination URL' : 'Access / download URL'}<input type="url" value={form.destination_url || ''} onChange={e => updateForm('destination_url',e.target.value)} placeholder="https://…"/><small>{!form.payment_required ? 'Customers will be sent directly to this link when they select the free listing.' : 'Optional link to the application or resource information.'}</small></label>{form.category === 'apps' && <label>Platform<select value={form.platform || ''} onChange={e => updateForm('platform',e.target.value)}><option value="">Select platform</option><option>Android</option><option>iOS</option><option>Web</option><option>Android & iOS</option><option>All platforms</option></select></label>}</>}
        {form.category === 'events' && <><div className="two-fields"><label>Event starts<input type="datetime-local" value={form.event_starts_at || ''} onChange={e => updateForm('event_starts_at',e.target.value)}/></label><label>Event ends<input type="datetime-local" value={form.event_ends_at || ''} onChange={e => updateForm('event_ends_at',e.target.value)}/></label></div><label>Venue<input value={form.venue || ''} onChange={e => updateForm('venue',e.target.value)} placeholder="Event venue"/></label></>}
        <div className="editor-actions"><button type="button" className="button button-outline" disabled={saving} onClick={() => setShowForm(false)}>Cancel</button><button className="button button-dark" type="submit" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save changes' : 'Create listing'}<ArrowRight size={16}/></button></div>
      </form>
    </section></div>}
  </AdminFrame>
}


function PaymentResult() {
  const [state, setState] = useState({ loading: true, data: null, error: '' })
  const reference = useMemo(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('reference') || params.get('trxref') || ''
  }, [])

  useEffect(() => {
    let active = true
    async function verify() {
      if (!reference) {
        if (active) setState({ loading: false, data: null, error: 'No payment reference was returned by the payment provider.' })
        return
      }
      try {
        const response = await fetch('/api/store?action=verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reference })
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(data?.error || 'Payment verification failed.')
        if (active) setState({ loading: false, data, error: data?.error || '' })
      } catch (error) {
        if (active) setState({ loading: false, data: null, error: error.message || 'We could not verify this payment.' })
      }
    }
    verify()
    return () => { active = false }
  }, [reference])

  const paid = state.data?.verified && state.data?.payment_status === 'paid'
  const deposit = state.data?.verified && state.data?.payment_status === 'deposit_paid'
  return <>
    <Header count={0} onCart={() => {}}/>
    <main className="payment-result section-wrap">
      <div className="payment-result-card">
        <span className="eyebrow">CCG WORLD STORE · PAYMENT STATUS</span>
        {state.loading ? <><div className="checkout-success-icon"><RefreshCw size={25}/></div><h1>Confirming your payment…</h1><p>Please keep this page open while we securely verify the transaction with Paystack.</p></>
          : paid ? <><div className="checkout-success-icon"><ShieldCheck size={27}/></div><h1>Payment confirmed.</h1><p>Your order has been recorded successfully. Your receipt and fulfilment records are now saved in the Store system.</p><div className="checkout-review-card"><div><span>Order reference</span><strong>{state.data.order_reference}</strong></div><div><span>Receipt</span><strong>{state.data.receipt_number || 'Being prepared'}</strong></div></div></>
          : deposit ? <><div className="checkout-success-icon"><ShieldCheck size={27}/></div><h1>Deposit received.</h1><p>Your deposit has been verified. The remaining balance must be settled before tickets, vouchers or digital entitlements are issued.</p><div className="checkout-review-card"><div><span>Order reference</span><strong>{state.data.order_reference}</strong></div><div><span>Balance due</span><strong>{money(state.data.balance_due)}</strong></div></div></>
          : <><div className="checkout-success-icon"><RefreshCw size={25}/></div><h1>Payment not confirmed yet.</h1><p>{state.error || state.data?.message || 'Paystack has not confirmed a successful transaction.'} If money was deducted, do not pay again; contact Store support with your payment reference.</p><div className="checkout-review-card"><div><span>Paystack reference</span><strong>{reference || 'Unavailable'}</strong></div><div><span>Current status</span><strong>{state.data?.payment_status || 'Under review'}</strong></div></div><button className="button button-outline button-wide" onClick={() => window.location.reload()}>Check again <RefreshCw size={15}/></button></>}
        <a className="button button-dark button-wide" href="/">Return to the Store <ArrowRight size={16}/></a>
      </div>
    </main>
    <footer className="site-footer"><Brand light/><span>© {new Date().getFullYear()} Christian Church of God Mission. All rights reserved.</span><a href="https://ccgworld.org">CCG WORLD <ArrowUpRight size={14}/></a></footer>
  </>
}



function EntitlementQr({ value }) {
  const [source,setSource]=useState('')
  useEffect(()=>{
    let active=true
    QRCode.toDataURL(value,{width:150,margin:1,errorCorrectionLevel:'M'})
      .then(url=>{if(active)setSource(url)})
      .catch(()=>{if(active)setSource('')})
    return ()=>{active=false}
  },[value])
  return source?<img className="entitlement-qr" src={source} alt={"QR code for "+value}/>:null
}

function QrScanner({ onDetected, onClose }) {
  const videoRef=useRef(null)
  const callbackRef=useRef(onDetected)
  const [error,setError]=useState('')
  useEffect(()=>{callbackRef.current=onDetected},[onDetected])
  useEffect(()=>{
    let cancelled=false
    let stream=null
    let frame=0
    async function start(){
      if(!navigator.mediaDevices?.getUserMedia){setError('Camera access is unavailable. Enter the code manually.');return}
      if(!('BarcodeDetector' in window)){setError('QR scanning is not supported by this browser. Enter the code manually.');return}
      const detector=new window.BarcodeDetector({formats:['qr_code']})
      stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false})
      const video=videoRef.current
      if(!video)return
      video.srcObject=stream
      await video.play()
      const scan=async()=>{
        if(cancelled)return
        if(video.readyState>=2){
          try{
            const codes=await detector.detect(video)
            const value=codes.find(code=>code.rawValue)?.rawValue
            if(value){cancelled=true;callbackRef.current?.(value);return}
          }catch{setError('Could not read this QR code. Adjust the camera or enter the code manually.')}
        }
        if(!cancelled)frame=requestAnimationFrame(scan)
      }
      scan()
    }
    start().catch(()=>setError('Camera permission was denied or the camera is unavailable. Enter the code manually.'))
    return ()=>{
      cancelled=true
      if(frame)cancelAnimationFrame(frame)
      stream?.getTracks().forEach(track=>track.stop())
      if(videoRef.current)videoRef.current.srcObject=null
    }
  },[])
  return <div className="qr-scanner"><video ref={videoRef} playsInline muted/><div>{error&&<p className="form-error">{error}</p>}<p>Hold the ticket or voucher QR code in front of the camera.</p><button className="button button-outline" type="button" onClick={onClose}>Close scanner</button></div></div>
}

function CustomerAccount() {
  const [session, setSession] = useState(null)
  const [checking, setChecking] = useState(true)
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [orders, setOrders] = useState([])
  const [loadingOrders, setLoadingOrders] = useState(false)

  useEffect(() => {
    if (!supabase) { setChecking(false); return }
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (active) { setSession(data.session); setChecking(false) }
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      if (active) setSession(next)
    })
    return () => { active = false; listener.subscription.unsubscribe() }
  }, [])

  useEffect(() => {
    if (!session?.user) { setOrders([]); return }
    let active = true
    async function loadOrders() {
      setLoadingOrders(true)
      setError('')
      const { error: claimError } = await supabase.rpc('store_claim_customer_orders')
      if (claimError) {
        if (active) { setError('We could not connect your earlier guest orders. Please refresh or contact Store support.'); setLoadingOrders(false) }
        return
      }
      const { data, error: orderError } = await supabase
        .from('store_orders')
        .select('id,order_reference,created_at,total_amount,amount_paid,balance_due,payment_status,fulfilment_status,store_receipts(receipt_number,issued_at),store_order_items(id,item_name_snapshot,quantity,fulfilment_method,store_entitlements(id,entitlement_number,entitlement_type,quantity_covered,remaining_quantity,status,holder_name,metadata))')
        .order('created_at', { ascending: false })
      if (!active) return
      if (orderError) setError(orderError.message)
      else setOrders(data || [])
      setLoadingOrders(false)
    }
    loadOrders()
    return () => { active = false }
  }, [session?.user?.id])

  const sendLink = async (event) => {
    event.preventDefault()
    if (!supabase || sending) return
    setSending(true); setError(''); setMessage('')
    const { error: linkError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: `${window.location.origin}/account`, shouldCreateUser: true }
    })
    if (linkError) setError(linkError.message)
    else setMessage('A secure sign-in link has been sent. Open it on this device to view purchases made with this email address.')
    setSending(false)
  }

  const signOut = async () => { await supabase.auth.signOut(); setOrders([]); setMessage('') }
  const copyCode = async (code) => {
    try { await navigator.clipboard.writeText(code); setMessage('Voucher code copied.') }
    catch { setMessage('Select and copy the voucher code manually.') }
  }

  return <main className="account-shell">
    <header className="account-top"><Brand/><a className="back-link" href="/">Back to storefront <ArrowUpRight size={15}/></a></header>
    <section className="account-content">
      <span className="eyebrow">CCG WORLD STORE · CUSTOMER ACCOUNT</span>
      <h1>Your purchases, all in one place.</h1>
      <p className="account-intro">Access order details, payment receipts, event tickets and collection vouchers securely.</p>
      {!isSupabaseConfigured ? <div className="account-panel"><h2>Store connection required</h2><p>The Store account service is not configured yet.</p></div>
      : checking ? <div className="account-panel">Checking your sign-in…</div>
      : !session ? <div className="account-panel account-login">
        <div className="account-icon"><Mail size={23}/></div><h2>Sign in with your email</h2>
        <p>Enter the email address you used at checkout. We’ll send a secure sign-in link; no password is needed.</p>
        <form onSubmit={sendLink}><label>Email address<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email"/></label>
          {error && <p className="form-error">{error}</p>}{message && <p className="account-message">{message}</p>}
          <button className="button button-dark button-wide" type="submit" disabled={sending}>{sending ? 'Sending secure link…' : 'Email me a sign-in link'} <ArrowRight size={16}/></button>
        </form>
      </div> : <>
        <div className="account-toolbar"><div><span className="eyebrow">SIGNED IN AS</span><strong>{session.user.email}</strong></div><button className="button button-outline" onClick={signOut}>Sign out <LogOut size={15}/></button></div>
        {message && <p className="account-message">{message}</p>}{error && <p className="form-error">{error}</p>}
        {loadingOrders ? <div className="account-panel">Loading your purchases…</div>
        : orders.length === 0 ? <div className="account-panel"><div className="account-icon"><ShoppingBag size={23}/></div><h2>No purchases found yet</h2><p>When you complete a purchase using this email address, your orders and fulfilment details will appear here.</p><a className="button button-dark" href="/">Explore the Store <ArrowRight size={16}/></a></div>
        : <div className="account-orders">{orders.map(order=><article className="account-order" key={order.id}>
          <div className="account-order-head"><div><span className="eyebrow">ORDER · {order.order_reference}</span><p>{new Date(order.created_at).toLocaleDateString('en-NG',{day:'numeric',month:'long',year:'numeric'})}</p></div><span className={`order-status status-${order.payment_status}`}>{String(order.payment_status).replace('_',' ')}</span></div>
          <div className="account-order-total"><div><span>Order total</span><strong>{money(order.total_amount)}</strong></div><div><span>Paid</span><strong>{money(order.amount_paid)}</strong></div><div><span>Balance due</span><strong>{money(order.balance_due)}</strong></div></div>
          {(order.store_order_items || []).map(item=><div className="account-order-item" key={item.id}>
            <div className="account-item-title"><strong>{item.item_name_snapshot}</strong><span>Quantity: {item.quantity}</span></div>
            {(item.store_entitlements || []).length > 0 && <div className="account-entitlements">{item.store_entitlements.map(entitlement=><div className="account-entitlement" key={entitlement.id}>
              <div><span className="eyebrow">{entitlement.entitlement_type.replace('_',' ')}</span><strong>{entitlement.holder_name || 'Order holder'}</strong><small>{entitlement.quantity_covered} item(s) · {entitlement.status.replace('_',' ')}</small></div>
              <div className="account-code"><code>{entitlement.entitlement_number}</code><button type="button" onClick={()=>copyCode(entitlement.entitlement_number)}>Copy code</button>{(entitlement.entitlement_type === "event_ticket" || entitlement.entitlement_type === "collection_voucher") && <EntitlementQr value={entitlement.entitlement_number}/>}</div>
              {entitlement.entitlement_type === 'digital_access' && /^https?:\/\//i.test(entitlement.metadata?.destination_url || '') && <a className="text-action" href={entitlement.metadata.destination_url} target="_blank" rel="noreferrer">Open digital item <ArrowUpRight size={14}/></a>}
            </div>)}</div>}
          </div>)}
          <div className="account-order-foot"><span><ReceiptText size={15}/> {order.store_receipts?.receipt_number ? `Receipt ${order.store_receipts.receipt_number}` : 'Payment record'}</span><strong>{order.fulfilment_status.replace('_',' ')}</strong></div>
        </article>)}</div>}
      </>}
    </section>
    <footer className="account-footer">© {new Date().getFullYear()} Christian Church of God Mission · <a href="/">CCG WORLD Store</a></footer>
  </main>
}


function ModeratorDashboard() {
  const [session,setSession]=useState(null)
  const [checking,setChecking]=useState(true)
  const [allowed,setAllowed]=useState(false)
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [authError,setAuthError]=useState('')
  const [query,setQuery]=useState('')
  const [results,setResults]=useState([])
  const [searching,setSearching]=useState(false)
  const [busyId,setBusyId]=useState('')
  const [quantities,setQuantities]=useState({})
  const [notice,setNotice]=useState('')
  const [error,setError]=useState('')
  const [cameraOpen,setCameraOpen]=useState(false)

  useEffect(()=>{
    if(!supabase){setChecking(false);return}
    let active=true
    supabase.auth.getSession().then(({data})=>{if(active){setSession(data.session);setChecking(false)}})
    const {data:listener}=supabase.auth.onAuthStateChange((_event,next)=>{if(active)setSession(next)})
    return ()=>{active=false;listener.subscription.unsubscribe()}
  },[])

  useEffect(()=>{
    if(!session?.user){setAllowed(false);return}
    let active=true
    Promise.all([
      supabase.from('profiles').select('role,suspended').eq('id',session.user.id).maybeSingle(),
      supabase.from('store_staff').select('role,is_active').eq('user_id',session.user.id).maybeSingle()
    ]).then(([profile,staff])=>{
      if(!active)return
      const profileRole=profile.data?.suspended?'':profile.data?.role||''
      const staffRole=staff.data?.is_active?staff.data.role:''
      setAllowed(['super_admin','admin','store_admin','moderator'].includes(profileRole)||['super_admin','store_admin','moderator'].includes(staffRole))
      setChecking(false)
    })
    return ()=>{active=false}
  },[session?.user?.id])

  const signIn=async(event)=>{
    event.preventDefault();setAuthError('')
    const {error:signInError}=await supabase.auth.signInWithPassword({email:email.trim(),password})
    if(signInError)setAuthError(signInError.message)
  }
  const searchValue=async(value)=>{
    if(!supabase||value.trim().length<2){setError('Enter at least two characters to search.');return}
    setSearching(true);setError('');setNotice('')
    const {data,error:searchError}=await supabase.rpc('store_search_entitlements',{p_query:value.trim()})
    if(searchError){setError(searchError.message);setResults([])}
    else setResults(Array.isArray(data)?data:[])
    setSearching(false)
  }
  const search=async(event)=>{event?.preventDefault();await searchValue(query)}
  const process=async(item,action)=>{
    if(busyId)return
    const quantity=action==='collect'?Number(quantities[item.id]||1):1
    if(action==='collect'&&(!Number.isInteger(quantity)||quantity<1||quantity>item.remaining_quantity)){setError('Enter a valid collection quantity.');return}
    setBusyId(item.id);setError('');setNotice('')
    const {data,error:actionError}=await supabase.rpc('store_process_entitlement',{
      p_entitlement_id:item.id,p_action:action,p_quantity:quantity,p_notes:null
    })
    if(actionError)setError(actionError.message)
    else{
      setNotice(action==='collect'?'Collection recorded successfully.':'Ticket admission recorded successfully.')
      setResults(old=>old.map(row=>row.id===item.id?{...row,status:data.status,remaining_quantity:data.remaining_quantity}:row))
    }
    setBusyId('')
  }

  return <AdminFrame>
    <div className="admin-heading"><span className="eyebrow">CCG WORLD STORE · FULFILMENT</span><h1>Tickets & collection.</h1><p>Find a purchaser or scan/enter a ticket or voucher code to verify an entitlement.</p></div>
    {!isSupabaseConfigured?<div className="form-panel"><h2>Store connection required</h2></div>
    :checking?<div className="form-panel">Checking your CCG WORLD account…</div>
    :!session?<div className="form-panel auth-panel"><span className="eyebrow">CCG WORLD ACCOUNT</span><h2>Sign in to verify purchases</h2><p>Use your assigned CCG WORLD account.</p><form onSubmit={signIn}>
      <label>Email address<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} autoComplete="username"/></label>
      <label>Password<input type="password" required value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password"/></label>
      {authError&&<p className="form-error">{authError}</p>}<button className="button button-dark button-wide" type="submit">Sign in <ArrowRight size={16}/></button>
    </form></div>
    :!allowed?<div className="form-panel"><h2>Verification access is not assigned.</h2><p>Ask a Store administrator to grant moderator access or assign products to your account.</p><button className="button button-outline" onClick={()=>supabase.auth.signOut()}>Sign out <LogOut size={15}/></button></div>
    :<div className="verification-layout">
      <div className="verification-panel"><div className="verification-title"><div className="account-icon"><ShieldCheck size={22}/></div><div><h2>Verify a ticket or voucher</h2><p>Search by code, attendee, purchaser, order reference or product name.</p></div></div>
        <form className="verification-search" onSubmit={search}><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Enter code or purchaser name…" autoComplete="off"/><button className="button button-dark" type="submit" disabled={searching}>{searching?'Searching…':<><Search size={16}/> Search</>}</button><button className="button button-outline" type="button" onClick={()=>setCameraOpen(true)}>Scan QR</button></form>{cameraOpen&&<QrScanner onClose={()=>setCameraOpen(false)} onDetected={value=>{setCameraOpen(false);setQuery(value);searchValue(value)}}/>}
        {notice&&<p className="account-message">{notice}</p>}{error&&<p className="form-error">{error}</p>}
        {results.length===0&&!searching?<div className="verification-empty"><Ticket size={25}/><p>Search results will appear here. Only items within your assigned verification scope will be shown.</p></div>
        :<div className="verification-results">{results.map(item=><article className="verification-card" key={item.id}>
          <div className="verification-card-head"><div><span className="eyebrow">{item.entitlement_type.replace('_',' ')} · {item.entitlement_number}</span><h3>{item.product_name}</h3></div><span className={`order-status status-${item.status}`}>{item.status.replace('_',' ')}</span></div>
          <div className="verification-details"><div><span>Attendee / holder</span><strong>{item.holder_name||item.customer_name}</strong></div><div><span>Purchaser</span><strong>{item.customer_name}</strong></div><div><span>Order</span><strong>{item.order_reference}</strong></div><div><span>Quantity remaining</span><strong>{item.remaining_quantity} / {item.quantity_covered}</strong></div></div>
          {item.status==='valid'||item.status==='partially_collected'?<div className="verification-actions">
            {item.entitlement_type==='collection_voucher'?<><label>Quantity to collect<input type="number" min="1" max={item.remaining_quantity} value={quantities[item.id]||1} onChange={e=>setQuantities(old=>({...old,[item.id]:e.target.value}))}/></label><button className="button button-dark" disabled={busyId===item.id} onClick={()=>process(item,'collect')}>{busyId===item.id?'Saving…':'Record collection'}</button></>
            :item.entitlement_type==='event_ticket'?<button className="button button-dark" disabled={busyId===item.id} onClick={()=>process(item,'redeem')}>{busyId===item.id?'Saving…':'Admit attendee'}</button>:<span className="muted">This entitlement is not collected at an event desk.</span>}
          </div>:<p className="verification-closed">This entitlement has already been used or is no longer valid.</p>}
        </article>)}</div>}
      </div>
      <div className="verification-side"><span className="eyebrow">MODERATOR GUIDANCE</span><h3>Check before confirming.</h3><ul><li>Match the attendee or purchaser name.</li><li>Confirm the product and order reference.</li><li>For split vouchers, record only the quantity handed over.</li><li>Each event ticket can admit one attendee once.</li></ul><button className="button button-outline" onClick={()=>supabase.auth.signOut()}>Sign out <LogOut size={15}/></button></div>
    </div>}
  </AdminFrame>
}

function AdminFrame({ children }) {
  return <main className="admin-shell"><div className="admin-top"><Brand/><div className="admin-top-actions"><a className="back-link" href="/">Back to storefront <ArrowUpRight size={15}/></a></div></div>{children}</main>
}

function App() {
  const [items, setItems] = useState([])
  const [active, setActive] = useState('all')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(null)
  const [cart, setCart] = useState([])
  const [basketOpen, setBasketOpen] = useState(false)
  const [checkoutOpen, setCheckoutOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const isPaymentVerify = window.location.pathname === '/payment/verify'
  const isAccount = window.location.pathname.startsWith('/account')
  const isAdmin = window.location.pathname.startsWith('/admin')
  const isModerator = window.location.pathname.startsWith('/moderator')

  useEffect(() => {
    let alive = true
    async function load() {
      if (!isSupabaseConfigured) { setLoading(false); return }
      const { data, error } = await supabase.from('store_products').select('*').eq('status', 'published').order('is_featured', { ascending: false }).order('created_at', { ascending: false })
      if (alive) { if (!error && data) setItems(data); setLoading(false) }
    }
    load()
    return () => { alive = false }
  }, [])

  const filtered = useMemo(() => items.filter(item => (active === 'all' || item.category === active) && `${item.name} ${item.description || ''}`.toLowerCase().includes(query.toLowerCase())), [items, active, query])
  const selectProduct = (item) => {
    if (!item.payment_required) {
      const destination = (item.destination_url || '').trim()
      if (destination) {
        try {
          const url = new URL(destination)
          if (url.protocol === 'https:' || url.protocol === 'http:') { window.location.assign(url.href); return }
        } catch { /* Invalid or incomplete destination: keep the user on the listing. */ }
      }
      setSelected(item)
      return
    }
    setSelected(item)
  }
  const addToCart = (item) => { setCart(old => { const found = old.find(line => line.item.id === item.id); if (found) return old.map(line => line.item.id === item.id ? { ...line, quantity: line.quantity + 1 } : line); return [...old, { item, quantity: 1 }] }); setSelected(null); setBasketOpen(true) }
  const changeCartQuantity = (id, quantity) => setCart(old => old.map(line => line.item.id !== id ? line : { ...line, quantity: Math.max(1, Math.min(quantity, line.item.max_per_order || (line.item.unlimited_stock || line.item.quantity_available == null ? 999 : line.item.quantity_available))) }))
  const removeCartItem = (id) => setCart(old => old.filter(line => line.item.id !== id))

  if (isPaymentVerify) return <PaymentResult/>
  if (isAccount) return <CustomerAccount/>
  if (isAdmin) return <AdminDashboard/>
  if (isModerator) return <ModeratorDashboard/>
  return <>
    <Header count={cart.reduce((sum,line)=>sum+line.quantity,0)} onCart={() => setBasketOpen(true)}/>
    <main>
      <section className="hero" style={{ backgroundImage: "linear-gradient(90deg, rgba(9,27,21,.92) 0%, rgba(9,27,21,.76) 48%, rgba(9,27,21,.30) 100%), url(\"https://i.supaimg.com/1739aa73-7db3-421e-bcc6-c1f2a1820361/3c84db62-9054-4214-96c8-5fb7820b8778.jpg\")" }}><div className="hero-grain"/><div className="hero-content"><div className="hero-kicker"><span/> THE OFFICIAL CCG WORLD STORE</div>
        <h1>Faith, resources<br/><em>& everything in between.</em></h1><p>Discover official applications, thoughtful publications and upcoming gatherings from the Christian Church of God Mission.</p>
        <a className="button button-light" href="#discover">Explore the store <ArrowDownRight size={17}/></a></div>
        <div className="hero-aside"><span>01 / 03</span><div className="hero-line"/><span>OFFICIAL · PURPOSEFUL · CONNECTED</span></div><div className="hero-orbit orbit-one"/><div className="hero-orbit orbit-two"/>
        <div className="hero-stamp"><Church size={22}/><span>CHRISTIAN CHURCH<br/>OF GOD MISSION</span></div>
      </section>
      <section className="intro-strip"><span>ONE PLACE FOR THE CCG WORLD COMMUNITY</span><span>APPLICATIONS <b>·</b> PUBLICATIONS <b>·</b> EVENTS</span></section>
      <section className="discover section-wrap" id="discover"><div className="section-heading"><div><span className="eyebrow">THE COLLECTION</span><h2>Explore what’s available.</h2><p>Official resources and experiences, brought together in one place.</p></div>
        <div className="search-box"><Search size={17}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search the store…"/>{query && <button onClick={() => setQuery('')}><X size={15}/></button>}</div></div>
        <div className="category-row">{categories.map(c => <button key={c.id} className={active === c.id ? 'category active' : 'category'} onClick={() => setActive(c.id)}>{c.label}</button>)}</div>
        {filtered.length ? <div className="product-grid">{filtered.map(item => <ProductCard key={item.id} item={item} onSelect={selectProduct}/>)}</div> : <EmptyState configured={isSupabaseConfigured} loading={loading}/>}
      </section>
      <section className="feature-band" id="apps"><div className="feature-icon"><Smartphone size={27}/></div><div><span className="eyebrow">MADE FOR THE COMMUNITY</span><h2>Official CCG WORLD applications.</h2><p>Find the digital tools created to support worship, learning and connection across our community.</p></div><a href="#discover" className="round-link" aria-label="Explore applications"><ArrowUpRight/></a></section>
      <section className="event-band" id="events"><div><span className="eyebrow">GATHER WITH PURPOSE</span><h2>Be part of what’s next.</h2><p>Find upcoming CCG gatherings and secure your place through official event ticketing.</p></div><div className="event-art"><CalendarDays size={42}/><span>MEET · WORSHIP · GROW</span></div></section>
      <section className="newsletter section-wrap" id="publications"><div><span className="eyebrow">STAY IN THE KNOW</span><h2>New resources. Meaningful moments.</h2><p>Check back for new publications, presales and upcoming events.</p></div><a href="https://ccgworld.org" className="button button-outline">Visit CCG WORLD <ExternalLink size={15}/></a></section>

    </main>
    <footer className="site-footer"><Brand light/><span>© {new Date().getFullYear()} Christian Church of God Mission. All rights reserved.</span><a href="https://ccgworld.org">CCG WORLD <ArrowUpRight size={14}/></a></footer>
    <DetailModal item={selected} onClose={() => setSelected(null)} onAdd={addToCart}/>
    {basketOpen && <BasketModal cart={cart} onClose={() => setBasketOpen(false)} onCheckout={() => { setBasketOpen(false); setCheckoutOpen(true) }} onChangeQuantity={changeCartQuantity} onRemove={removeCartItem}/>}
    {checkoutOpen && <CheckoutModal cart={cart} onClose={() => setCheckoutOpen(false)}/>}
  </>
}

export default App
