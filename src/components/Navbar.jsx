import { useState, useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useTheme } from '../contexts/ThemeContext'
import supabase from '../lib/supabase'
import { getSiteSetting, setSiteSettingCache } from '../lib/siteSettings'
import AppDownloadBanner from './AppDownloadBanner'
import {
  Home, BookOpen, Calendar, Clapperboard, Info, FileText, Newspaper,
  Image as ImageIcon, Church, Globe, HeartHandshake, Phone, Radio,
  Music, Sunrise, Mic, ScrollText, Search, Sun, Moon, Bell,
  ChevronUp, ChevronDown, Check, Menu, X, WifiOff, CheckCircle2, Plus
} from 'lucide-react'

const BELL_SEEN_KEY = 'ccg-notif-last-seen'

const LANGUAGES = [
  { code: 'en',    label: 'English',    flag: '🇬🇧' },
  { code: 'yo',    label: 'Yoruba',     flag: '🇳🇬' },
  { code: 'ig',    label: 'Igbo',       flag: '🇳🇬' },
  { code: 'ha',    label: 'Hausa',      flag: '🇳🇬' },
  { code: 'fr',    label: 'French',     flag: '🇫🇷' },
  { code: 'pt',    label: 'Portuguese', flag: '🇵🇹' },
  { code: 'es',    label: 'Spanish',    flag: '🇪🇸' },
  { code: 'ar',    label: 'Arabic',     flag: '🇸🇦' },
  { code: 'zh-CN', label: 'Chinese',    flag: '🇨🇳' },
  { code: 'sw',    label: 'Swahili',    flag: '🌍' },
]

function setGoogleTranslateCookie(lang) {
  if (lang === 'en') {
    document.cookie = 'googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;'
    document.cookie = 'googtrans=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/; domain=' + window.location.hostname
    window.location.reload()
    return
  }
  const val = `/en/${lang}`
  document.cookie = `googtrans=${val}; path=/`
  document.cookie = `googtrans=${val}; path=/; domain=${window.location.hostname}`
  window.location.reload()
}

const NAV_LINKS = [
  { to:'/',               label:'Home',         Icon: Home },
  { to:'/events',         label:'Events',       Icon: Calendar },
  { to:'/about',          label:'About',        Icon: Info },
  { to:'/gallery',        label:'Gallery',      Icon: ImageIcon },
  { to:'/sabbath-school', label:'Sabbath',      Icon: BookOpen },
  { to:'/find-church',    label:'Find Church',  Icon: Church },
  { to:'/prayer-wall',    label:'Prayer Wall',  Icon: HeartHandshake },
  { to:'/contact',        label:'Contact',      Icon: Phone },
  { to:'/newsletter#subscribe', label:'The Chronicle', Icon: Newspaper },
]

const OFFLINE_LINKS = [
  { to:'/bible',          label:'Bible',          sub:'Full KJV offline',     Icon: BookOpen },
  { to:'/hymnal',         label:'Hymnal',         sub:'Songs & lyrics',       Icon: Music },
  { to:'/devotional',     label:'Daily Word',     sub:'365 devotionals',      Icon: Sunrise },
  { to:'/podcast',        label:'A Moment a Day', sub:'1-5 min episodes',     Icon: Mic },
  { to:'/divine-service', label:'Divine Service', sub:'Sabbath, sermons & more', Icon: ScrollText },
]

export default function Navbar() {
  const [scrolled, setScrolled]       = useState(false)
  const [menuOpen, setMenuOpen]       = useState(false)
  const [offlineOpen, setOfflineOpen] = useState(false)
  const [isLive, setIsLive]           = useState(false)
  const [unread, setUnread]           = useState(0)
  const [activeProg, setActiveProg]   = useState(false)
  const { pathname } = useLocation()
  const { user, profile, signOut } = useAuth()
  const { dark, toggle: toggleTheme } = useTheme()
  const navigate = useNavigate()
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQ, setSearchQ]       = useState('')
  const [langOpen, setLangOpen]     = useState(false)

  const currentLang = (() => {
    try {
      const m = document.cookie.match(/googtrans=\/en\/([^;]+)/)
      return m ? m[1] : 'en'
    } catch { return 'en' }
  })()

  useEffect(() => {
    const h = () => setScrolled(window.scrollY > 40)
    window.addEventListener('scroll', h)
    return () => window.removeEventListener('scroll', h)
  }, [])
  useEffect(() => { setMenuOpen(false); setOfflineOpen(false); setLangOpen(false); setSearchOpen(false) }, [pathname])

  useEffect(() => {
    supabase.from('programmes').select('id').eq('is_active', true).limit(1)
      .then(({ data }) => setActiveProg(!!(data?.length)))
    const sub = supabase.channel('nav-prog')
      .on('postgres_changes', { event:'*', schema:'public', table:'programmes' },
        async () => {
          const { data } = await supabase.from('programmes').select('id').eq('is_active', true).limit(1)
          setActiveProg(!!(data?.length))
        })
      .subscribe()
    return () => supabase.removeChannel(sub)
  }, [])

  useEffect(() => {
    getSiteSetting('live').then(value => setIsLive(!!value?.isLive))
    const sub = supabase.channel('nav-live')
      .on('postgres_changes', { event:'UPDATE', schema:'public', table:'site_settings', filter:'key=eq.live' },
        payload => { setIsLive(!!payload.new.value?.isLive); setSiteSettingCache('live', payload.new.value) })
      .subscribe()
    return () => supabase.removeChannel(sub)
  }, [])

  useEffect(() => {
    const lastSeen = localStorage.getItem(BELL_SEEN_KEY)
    const query = supabase.from('notification_logs').select('*', { count: 'exact', head: true })
    if (lastSeen) query.gt('sent_at', lastSeen)
    query.then(({ count }) => setUnread(count || 0))

    const ch = supabase.channel('nav-notif')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notification_logs' },
        () => setUnread(n => n + 1))
      .subscribe()
    return () => supabase.removeChannel(ch)
  }, [])

  const isHome = pathname === '/'
  const solid  = scrolled || !isHome || menuOpen
  const initials = (profile?.display_name || profile?.full_name || '?').charAt(0).toUpperCase()

  const LiveLink = ({ mobile }) => (
    <Link to="/live" style={{
      display:'flex', alignItems:'center', gap:6,
      color: pathname==='/live' ? 'var(--gold)' : isLive ? '#ff4444' : 'rgba(255,255,255,0.82)',
      fontWeight: pathname==='/live' || isLive ? 700 : 500,
      fontSize: mobile ? '0.95rem' : '0.82rem',
      padding: mobile ? '12px 22px' : '6px 10px',
      borderRadius:6, textDecoration:'none',
      borderLeft: mobile ? (pathname==='/live' ? '3px solid var(--gold)' : '3px solid transparent') : 'none',
    }}>
      {isLive && <span style={{width:7,height:7,borderRadius:'50%',background:'#ff4444',animation:'blink 1s infinite',display:'inline-block',flexShrink:0}} />}
      <Radio size={mobile ? 18 : 14} /> Live{isLive ? ' Now' : ''}
    </Link>
  )

  return (
    <>
      <nav style={{
        position:'fixed', top:0, left:0, right:0, zIndex:1000,
        background: solid ? 'rgba(10,38,18,0.97)' : 'transparent',
        backdropFilter: solid ? 'blur(14px)' : 'none',
        boxShadow: solid ? '0 2px 24px rgba(0,0,0,0.22)' : 'none',
        transition:'background 0.3s,box-shadow 0.3s',
        padding:'0 5%',
      }}>
        <div style={{maxWidth:1160,margin:'0 auto',display:'flex',alignItems:'center',justifyContent:'space-between',height:66}}>

          {/* Logo */}
          <Link to="/" style={{display:'flex',alignItems:'center',gap:10,textDecoration:'none',flexShrink:0}}>
            <picture><source srcSet="/logo-sm.webp" type="image/webp" /><img src="/logo.webp" alt="CCG World" width={46} height={46} style={{width:46,height:46,objectFit:'contain',flexShrink:0,filter:'drop-shadow(0 2px 6px rgba(0,0,0,0.3))'}} /></picture>
            <div>
              <span style={{color:'white',fontFamily:'var(--font-display)',fontWeight:900,fontSize:'clamp(0.82rem,1.6vw,0.98rem)',lineHeight:1.1,display:'block'}}>CCG <span style={{color:'var(--gold)'}}>World</span></span>
              <span style={{color:'rgba(255,255,255,0.4)',fontSize:'0.55rem',letterSpacing:'0.18em',textTransform:'uppercase',fontWeight:700}}>Christian Church Of God Mission</span>
            </div>
          </Link>

          {/* Desktop nav */}
          <div className="desktop-nav" style={{display:'flex',alignItems:'center',gap:2}}>
            <div style={{padding:'18px 22px 12px',display:'grid',gap:24}}>
            <section>
              <div style={{fontSize:'.68rem',letterSpacing:'.16em',textTransform:'uppercase',fontWeight:800,color:'var(--gold)',marginBottom:5}}>Worship</div>
              <div style={{fontSize:'1.12rem',fontWeight:800,lineHeight:1.8}}>
                <Link to="/live" style={{color:'white'}}>Live</Link> · <Link to="/studio" style={{color:'white'}}>CCG Studio</Link> · <Link to="/sabbath-school" style={{color:'white'}}>Sabbath School</Link>
              </div><div style={{fontSize:'.78rem',color:'#b9d6c3'}}>Join the service, or watch it again.</div>
              {activeProg&&<Link to="/programme" style={{display:'inline-block',marginTop:6,color:'var(--gold)',fontSize:'.82rem',fontWeight:800}}>Current programme →</Link>}
            </section>
            <section>
              <div style={{fontSize:'.68rem',letterSpacing:'.16em',textTransform:'uppercase',fontWeight:800,color:'var(--gold)',marginBottom:5}}>Read</div>
              <div style={{fontSize:'1.12rem',fontWeight:800,lineHeight:1.8}}>
                <Link to="/read" style={{color:'white'}}>Open Read</Link> · <Link to="/bible" style={{color:'white'}}>Bible</Link> · <Link to="/hymnal" style={{color:'white'}}>Hymnal</Link> · <Link to="/devotional" style={{color:'white'}}>Daily Word</Link> · <Link to="/blog" style={{color:'white'}}>Blog</Link> · <Link to="/newsletter" style={{color:'white'}}>The Chronicle</Link> · <Link to="/sermons" style={{color:'white'}}>Sermons</Link>
              </div><div style={{fontSize:'.78rem',color:'#b9d6c3'}}>The Word and our publication, even offline.</div>
            </section>
            <section>
              <div style={{fontSize:'.68rem',letterSpacing:'.16em',textTransform:'uppercase',fontWeight:800,color:'var(--gold)',marginBottom:5}}>Community</div>
              <div style={{fontSize:'1.12rem',fontWeight:800,lineHeight:1.8}}>
                <Link to="/prayer-wall" style={{color:'white'}}>Prayer Wall</Link> · <Link to="/timeline" style={{color:'white'}}>Timeline</Link> · <Link to="/events" style={{color:'white'}}>Events</Link> · <Link to="/find-church" style={{color:'white'}}>Find a Church</Link>
              </div><div style={{fontSize:'.78rem',color:'#b9d6c3'}}>Pray, share and gather with the family.</div>
            </section>
            <section>
              <div style={{fontSize:'.68rem',letterSpacing:'.16em',textTransform:'uppercase',fontWeight:800,color:'var(--gold)',marginBottom:5}}>About</div>
              <div style={{fontSize:'1.12rem',fontWeight:800,lineHeight:1.8}}>
                <Link to="/about" style={{color:'white'}}>About us</Link> · <Link to="/contact" style={{color:'white'}}>Contact</Link>
              </div><div style={{fontSize:'.78rem',color:'#b9d6c3'}}>Who we are and how to reach us.</div>
            </section>
          </div>
          <Link to="/notifications"
              onClick={() => { localStorage.setItem(BELL_SEEN_KEY, new Date().toISOString()); setUnread(0) }}
              style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', width: 34, height: 34, borderRadius: '50%', background: 'rgba(255,255,255,0.08)', marginLeft: 4, flexShrink: 0, textDecoration: 'none', color:'white', transition: 'background 0.2s' }}
              onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.16)'}
              onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
              title="Notifications"
            >
              <Bell size={16} />
              {unread > 0 && (
                <span style={{ position: 'absolute', top: 2, right: 2, minWidth: 16, height: 16, borderRadius: 8, background: '#ef4444', color: 'white', fontSize: '0.62rem', fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px', border: '2px solid rgba(10,38,18,0.97)' }}>
                  {unread > 9 ? '9+' : unread}
                </span>
              )}
            </Link>

            {/* Auth */}
            {user ? (
              <div style={{display:'flex',alignItems:'center',gap:8,marginLeft:6}}>
                <Link to="/profile" title="My Profile" style={{display:'block',borderRadius:'50%',flexShrink:0,textDecoration:'none',transition:'opacity 0.2s'}} onMouseEnter={e=>e.currentTarget.style.opacity='0.8'} onMouseLeave={e=>e.currentTarget.style.opacity='1'}>
                  <div style={{width:32,height:32,borderRadius:'50%',background:'linear-gradient(135deg,var(--brand-base),var(--gold))',display:'flex',alignItems:'center',justifyContent:'center',color:'white',fontWeight:900,fontSize:'0.9rem',flexShrink:0,overflow:'hidden'}}>
                    {profile?.avatar_url ? <img src={profile.avatar_url} alt="" style={{width:32,height:32,borderRadius:'50%',objectFit:'cover'}} /> : initials}
                  </div>
                </Link>
                <button onClick={signOut} style={{color:'rgba(255,255,255,0.5)',background:'none',border:'none',cursor:'pointer',fontSize:'0.75rem',fontFamily:'var(--font-body)'}}>Sign out</button>
              </div>
            ) : (
              <Link to="/timeline" className="btn btn-gold" style={{padding:'7px 18px',fontSize:'0.78rem',marginLeft:6}}>Sign In</Link>
            )}
          </div>

          
        </div>
      </nav>

      {/* Desktop Search Overlay */}
      {searchOpen && (
        <div
          onClick={() => setSearchOpen(false)}
          style={{
            position:'fixed', inset:0, zIndex:1100,
            background:'rgba(0,0,0,0.45)', backdropFilter:'blur(3px)',
            display:'flex', alignItems:'flex-start', justifyContent:'center',
            paddingTop:84, paddingLeft:16, paddingRight:16,
          }}
        >
          <div
            onClick={e => e.stopPropagation()}
            style={{
              width:'100%', maxWidth:520,
              background:'var(--white, white)',
              borderRadius:16, padding:16,
              boxShadow:'0 16px 48px rgba(0,0,0,0.28)',
              border:'1px solid rgba(0,0,0,0.08)',
            }}
          >
            <div style={{ display:'flex', gap:8, alignItems:'center' }}>
              <Search size={18} style={{ color:'var(--brand-mid)', flexShrink:0 }} />
              <input
                autoFocus
                value={searchQ}
                onChange={e => setSearchQ(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Escape') setSearchOpen(false)
                  if (e.key === 'Enter' && searchQ.trim()) {
                    navigate('/search?q=' + encodeURIComponent(searchQ.trim()))
                    setSearchOpen(false)
                    setSearchQ('')
                  }
                }}
                placeholder="Search sermons, Bible, hymns, events…"
                style={{
                  flex:1, background:'var(--off-white, #f8faf8)',
                  border:'1.5px solid #e2e8f0', borderRadius:10,
                  padding:'10px 14px', color:'var(--text-dark, #052e10)',
                  fontFamily:'var(--font-body)', fontSize:'0.92rem', outline:'none',
                }}
              />
              <button
                onClick={() => {
                  if (searchQ.trim()) {
                    navigate('/search?q=' + encodeURIComponent(searchQ.trim()))
                    setSearchOpen(false)
                    setSearchQ('')
                  }
                }}
                style={{
                  background:'var(--gold)', color:'var(--brand-deep)',
                  border:'none', borderRadius:10, padding:'10px 16px',
                  fontWeight:800, cursor:'pointer', fontSize:'0.85rem',
                  fontFamily:'var(--font-body)', flexShrink:0,
                }}
              >Go</button>
              <button
                onClick={() => setSearchOpen(false)}
                aria-label="Close search"
                style={{
                  background:'transparent', border:'none', cursor:'pointer',
                  color:'var(--text-light)', padding:'6px 8px', display:'flex', alignItems:'center',
                }}
              ><X size={18} /></button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile overlay */}
      <div style={{position:'fixed',inset:0,zIndex:999,background:'rgba(0,0,0,0.5)',opacity:menuOpen?1:0,pointerEvents:menuOpen?'all':'none',transition:'opacity 0.28s'}} onClick={()=>setMenuOpen(false)} />

      {/* Mobile drawer */}
      <div style={{
        position:'fixed',top:0,right:0,bottom:0,zIndex:1000,
        width:'100vw',maxWidth:'100vw',background:'var(--brand-deep)',
        transform:menuOpen?'translateX(0)':'translateX(100%)',
        transition:'transform 0.3s cubic-bezier(0.4,0,0.2,1)',
        display:'flex',flexDirection:'column',
        boxShadow:'-8px 0 40px rgba(0,0,0,0.3)',overflowY:'auto',
      }}>
        <div style={{padding:'22px 20px 18px',borderBottom:'1px solid rgba(255,255,255,0.08)',display:'flex',justifyContent:'space-between',alignItems:'center'}}>
          <div style={{display:'flex',alignItems:'center',gap:10}}>
            <picture><source srcSet="/logo-sm.webp" type="image/webp" /><img src="/logo.webp" alt="CCG World" width={36} height={36} style={{width:36,height:36,objectFit:'contain',filter:'drop-shadow(0 1px 4px rgba(0,0,0,0.3))'}} /></picture>
            <div style={{color:'white',fontFamily:'var(--font-display)',fontWeight:900,fontSize:'1rem'}}>CCG <span style={{color:'var(--gold)'}}>World</span></div>
          </div>
          <button onClick={()=>setMenuOpen(false)} style={{color:'rgba(255,255,255,0.6)',background:'none',border:'none',cursor:'pointer',display:'flex',alignItems:'center'}} aria-label="Close menu"><X size={22} /></button>
        </div>
        <nav style={{padding:'8px 0',flex:1}}>
          {/* Mobile Search */}
          <div style={{ padding: '10px 16px 14px', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                value={searchQ}
                onChange={e => setSearchQ(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && searchQ.trim()) { navigate('/search?q=' + encodeURIComponent(searchQ.trim())); setMenuOpen(false); setSearchQ('') }
                }}
                placeholder="Search sermons, hymns, the Bible"
                style={{ flex: 1, background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.18)', borderRadius: 9, padding: '9px 14px', color: 'white', fontFamily: 'var(--font-body)', fontSize: '0.88rem', outline: 'none' }}
              />
              <button
                onClick={() => { if (searchQ.trim()) { navigate('/search?q=' + encodeURIComponent(searchQ.trim())); setMenuOpen(false); setSearchQ('') } }}
                style={{ background: 'var(--gold)', color: 'var(--brand-deep)', border: 'none', borderRadius: 9, padding: '9px 14px', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem', fontFamily: 'var(--font-body)', flexShrink: 0 }}
              >Go</button>
            </div>
          </div>
          <div className="mobile-menu-grid">
            {NAV_LINKS.map(({to,label,Icon})=>(
              <Link key={to} to={to} className="mobile-menu-link" style={{
                color:pathname===to?'var(--gold)':'rgba(255,255,255,0.82)',
                fontWeight:pathname===to?700:400,
                borderColor:pathname===to?'var(--gold)':'rgba(255,255,255,0.08)',
              }}><Icon size={17} /> {label}</Link>
            ))}
            <LiveLink mobile />
            {activeProg && (
              <Link to="/programme" className="mobile-menu-link" style={{
                color: pathname==='/programme' ? 'var(--gold)' : '#fbbf24',
                fontWeight:700, borderColor:'rgba(251,191,36,0.35)',
                background:'rgba(251,191,36,0.06)',
              }}><Calendar size={17} /> Programme</Link>
            )}
            <Link to="/notifications" className="mobile-menu-link"
              onClick={() => { localStorage.setItem(BELL_SEEN_KEY, new Date().toISOString()); setUnread(0) }}
              style={{color:pathname==='/notifications'?'var(--gold)':'rgba(255,255,255,0.82)',fontWeight:pathname==='/notifications'?700:400}}>
              <Bell size={17} /> Notifications
              {unread > 0 && <span style={{marginLeft:'auto',background:'#ef4444',color:'white',borderRadius:10,padding:'1px 7px',fontSize:'0.68rem',fontWeight:900}}>{unread}</span>}
            </Link>
            <button className="mobile-menu-link" onClick={toggleTheme}>
              {dark ? <Sun size={17} /> : <Moon size={17} />}
              <span>{dark ? 'Light Mode' : 'Dark Mode'}</span>
            </button>
          </div>

          <div style={{ margin:'12px 20px 6px', fontSize:'0.65rem', fontWeight:700, letterSpacing:'0.18em', textTransform:'uppercase', color:'rgba(255,255,255,0.35)' }}>Language</div>
          <div style={{ padding:'0 14px 10px', display:'flex', flexWrap:'wrap', gap:6 }}>
            {LANGUAGES.map(lang => (
              <button key={lang.code} onClick={() => setGoogleTranslateCookie(lang.code)}
                style={{ display:'flex', alignItems:'center', gap:5, padding:'7px 12px', borderRadius:20, border:`1.5px solid ${currentLang===lang.code?'var(--gold)':'rgba(255,255,255,0.18)'}`, background: currentLang===lang.code?'rgba(245,158,11,0.2)':'rgba(255,255,255,0.06)', color: currentLang===lang.code?'var(--gold)':'rgba(255,255,255,0.75)', fontFamily:'var(--font-body)', fontSize:'0.78rem', fontWeight: currentLang===lang.code?700:400, cursor:'pointer' }}>
                <span>{lang.flag}</span>{lang.label}
              </button>
            ))}
          </div>

          <div style={{margin:'10px 20px 5px',fontSize:'0.62rem',fontWeight:700,letterSpacing:'0.16em',textTransform:'uppercase',color:'rgba(255,255,255,0.35)'}}>More & Offline Resources</div>
          <div className="mobile-menu-grid mobile-more-grid">
            {OFFLINE_LINKS.map(({to,label,Icon})=>(
              <Link key={to} to={to} className="mobile-menu-link mobile-resource-link" style={{color:pathname===to?'var(--gold)':'rgba(255,255,255,0.75)',fontWeight:pathname===to?700:400}}>
                <Icon size={16} /> <span>{label}</span>
                <span className="mobile-offline-tag"><CheckCircle2 size={10} /> Offline</span>
              </Link>
            ))}
          </div>
        </nav>
        <div style={{padding:'16px 20px 32px',borderTop:'1px solid rgba(255,255,255,0.08)'}}>
          {user ? (
            <div>
              <Link to="/profile" style={{display:'flex',alignItems:'center',gap:10,marginBottom:10,textDecoration:'none'}}>
                <div style={{width:34,height:34,borderRadius:'50%',background:'linear-gradient(135deg,var(--brand-base),var(--gold))',display:'flex',alignItems:'center',justifyContent:'center',color:'white',fontWeight:900,fontSize:'0.9rem',flexShrink:0,overflow:'hidden'}}>
                  {profile?.avatar_url ? <img src={profile.avatar_url} alt="" style={{width:34,height:34,borderRadius:'50%',objectFit:'cover'}} /> : initials}
                </div>
                <div>
                  <div style={{color:'white',fontSize:'0.85rem',fontWeight:700}}>{profile?.display_name||profile?.full_name}</div>
                  <div style={{color:'rgba(255,255,255,0.4)',fontSize:'0.7rem'}}>View Profile →</div>
                </div>
              </Link>
              <button onClick={signOut} style={{width:'100%',padding:'11px',borderRadius:10,border:'1px solid rgba(255,255,255,0.15)',background:'transparent',color:'rgba(255,255,255,0.6)',cursor:'pointer',fontFamily:'var(--font-body)',fontSize:'0.85rem'}}>Sign Out</button>
            </div>
          ) : (
            <Link to="/timeline" className="btn btn-gold" style={{width:'100%',justifyContent:'center',padding:'12px'}}><Globe size={16} /> Join Community</Link>
          )}
          <Link to="/admin" style={{display:'block',textAlign:'center',marginTop:12,color:'rgba(255,255,255,0.25)',fontSize:'0.7rem'}}>Admin Panel</Link>
          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'center' }}>
            <AppDownloadBanner compact />
          </div>
        </div>
      </div>

      {/* Mobile Bottom Navigation Bar (5 Native Tabs) */}
      <nav className="mobile-bottom-nav" aria-label="Mobile quick navigation">
        {[
          { to:'/',         Icon: Home,     label:'Home' },
          { to:'/read',    Icon: BookOpen, label:'Read' },
          { to:'/studio',  Icon: Clapperboard, label:'Watch' },
          { to:'/timeline', Icon: Globe,    label:'Community' },
        ].map(({ to, Icon, label }) => {
          const active = pathname === to
          return (
            <Link
              key={to}
              to={to}
              className="mobile-bottom-item"
              style={{
                color: active ? (dark ? 'var(--gold)' : 'var(--brand-mid)') : 'var(--text-light)',
                fontWeight: active ? 800 : 500,
              }}
            >
              <Icon size={20} strokeWidth={active ? 2.4 : 1.9} />
              <span style={{ fontSize:'0.65rem', letterSpacing:'0.02em' }}>{label}</span>
            </Link>
          )
        })}
        <button
          onClick={() => setMenuOpen(true)}
          className="mobile-bottom-item"
          style={{
            color: menuOpen ? (dark ? 'var(--gold)' : 'var(--brand-mid)') : 'var(--text-light)',
            fontWeight: menuOpen ? 800 : 500,
            background:'none', border:'none', cursor:'pointer', fontFamily:'var(--font-body)',
          }}
        >
          <Menu size={20} strokeWidth={menuOpen ? 2.4 : 1.9} />
          <span style={{ fontSize:'0.65rem', letterSpacing:'0.02em' }}>More</span>
        </button>
      </nav>

      <style>{`
        @keyframes blink{0%,100%{opacity:1}50%{opacity:0.3}}
        .mobile-menu-grid {
          display:grid;
          grid-template-columns:repeat(2,minmax(0,1fr));
          gap:6px;
          padding:8px 14px;
        }
        .mobile-menu-link {
          min-width:0;
          min-height:40px;
          display:flex;
          align-items:center;
          gap:8px;
          padding:8px 10px;
          border:1px solid rgba(255,255,255,0.08);
          border-radius:9px;
          color:rgba(255,255,255,0.82);
          background:rgba(255,255,255,0.035);
          font:500 0.82rem var(--font-body);
          text-decoration:none;
          text-align:left;
          line-height:1.2;
        }
        .mobile-menu-link svg { flex-shrink:0; }
        .mobile-more-grid { padding-top:5px; }
        .mobile-resource-link { min-height:38px; gap:7px; font-size:0.76rem; }
        .mobile-offline-tag {
          margin-left:auto;
          display:inline-flex;
          align-items:center;
          gap:3px;
          color:var(--brand-light);
          font-size:0.58rem;
          font-weight:700;
          flex-shrink:0;
        }
        .mobile-menu-grid > a[href="/live"] {
          padding:8px 10px;
          border:1px solid rgba(255,255,255,0.08);
          border-radius:9px;
          background:rgba(255,255,255,0.035);
          font-size:0.82rem;
        }
        .mobile-bottom-nav {
          display: none;
          position: fixed;
          bottom: 0;
          left: 0;
          right: 0;
          z-index: 998;
          height: 62px;
          background: var(--white, white);
          border-top: 1px solid rgba(0,0,0,0.08);
          box-shadow: 0 -4px 20px rgba(0,0,0,0.08);
          grid-template-columns: repeat(5, 1fr);
          align-items: center;
          padding-bottom: env(safe-area-inset-bottom, 0px);
        }
        [data-theme="dark"] .mobile-bottom-nav {
          background: rgba(10,38,18,0.96);
          border-top-color: rgba(255,255,255,0.1);
        }
        .mobile-bottom-item {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 3px;
          text-decoration: none;
          height: 100%;
          transition: color 0.15s;
        }
        @media(max-width:960px){
          .desktop-nav{display:none!important;}
          .mobile-bottom-nav{display:grid!important;}
          body{padding-bottom:62px;}
        }
        @media(min-width:961px){
          .mobile-bottom-nav{display:none!important;}
        }
      `}</style>
    </>
  )
}