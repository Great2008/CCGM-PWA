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
  ChevronUp, ChevronDown, Check, Menu, X, WifiOff, CheckCircle2, Plus, UserRound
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
  { to:'/',                    label:'Home',       Icon: Home },
  { to:'/sermons',             label:'Sermons',    Icon: Clapperboard },
  { to:'/events',              label:'Events',     Icon: Calendar },
  { to:'/about',               label:'About',      Icon: Info },
  { to:'/blog',                label:'Blog',       Icon: FileText },
  { to:'/newsletter#subscribe',label:'The Chronicle', Icon: Newspaper },
  { to:'/bible',               label:'Bible',      Icon: BookOpen },
  { to:'/hymnal',              label:'Hymnal',     Icon: Music },
  { to:'/devotional',          label:'Devotional', Icon: Sunrise },
  { to:'/timeline',            label:'Timeline',   Icon: Globe },
  { to:'/gallery',             label:'Gallery',    Icon: ImageIcon },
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
  const [moreOpen, setMoreOpen]     = useState(false)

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
  useEffect(() => { setLangOpen(false); setSearchOpen(false); setMoreOpen(false) }, [pathname])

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
  const solid  = scrolled || !isHome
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

      {/* Mobile bottom tab bar */}
      <nav className="mobile-bottom-nav" aria-label="Mobile quick navigation">
        {[
          { to:'/', Icon:Home, label:'Home' },
          { to:'/read', Icon:BookOpen, label:'Read' },
          { to:'/studio', Icon:Clapperboard, label:'Watch' },
          { to:'/timeline', Icon:Globe, label:'Community' },
          { to:'/events', Icon:Calendar, label:'Events' },
        ].map(({to,Icon,label})=>{
          const active = pathname === to
          return <Link key={to} to={to} className="mobile-bottom-item" style={{color:active?(dark?'var(--gold)':'var(--brand-mid)'):'var(--text-light)',fontWeight:active?800:500}}>
            <Icon size={20} strokeWidth={active?2.4:1.9}/><span style={{fontSize:'0.65rem',letterSpacing:'0.02em'}}>{label}</span>
          </Link>
        })}
        <button type="button" className="mobile-bottom-item mobile-more-button"
          onClick={() => setMoreOpen(open => !open)}
          aria-expanded={moreOpen} aria-controls="mobile-more-panel"
          style={{color:moreOpen?(dark?'var(--gold)':'var(--brand-mid)'):'var(--text-light)',fontWeight:moreOpen?800:500}}>
          <Menu size={20} strokeWidth={moreOpen?2.4:1.9}/><span style={{fontSize:'0.65rem',letterSpacing:'0.02em'}}>More</span>
        </button>
      </nav>

      {moreOpen && (
        <div className="mobile-more-backdrop" onClick={() => setMoreOpen(false)}>
          <section id="mobile-more-panel" className="mobile-more-panel" role="dialog" aria-modal="true" aria-label="More navigation" onClick={e => e.stopPropagation()}>
            <div className="mobile-more-heading"><strong>Explore CCG World</strong><button type="button" onClick={() => setMoreOpen(false)} aria-label="Close more menu"><X size={20}/></button></div>
            <div className="mobile-more-grid">
              {[
                ...NAV_LINKS,
                {to:'/live',label:'Live',Icon:Radio},
                {to:'/studio',label:'Studio',Icon:Clapperboard},
                {to:'/sabbath-school',label:'Sabbath School',Icon:BookOpen},
                {to:'/divine-service',label:'Divine Service',Icon:ScrollText},
                {to:'/prayer-wall',label:'Prayer Wall',Icon:HeartHandshake},
                {to:'/find-church',label:'Find a Church',Icon:Church},
                {to:'/contact',label:'Contact',Icon:Phone},
              ].map(({to,label,Icon}) => (
                <Link key={to} to={to} onClick={() => setMoreOpen(false)} className="mobile-more-link">
                  <Icon size={19}/><span>{label}</span>
                </Link>
              ))}
              <Link to="/profile" onClick={() => setMoreOpen(false)} className="mobile-more-link">
                <UserRound size={19}/><span>Profile</span>
              </Link>
              <button type="button" onClick={toggleTheme} className="mobile-more-link mobile-more-action"
                aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} aria-pressed={dark}>
                {dark ? <Sun size={19}/> : <Moon size={19}/>}
                <span>Dark Mode</span>
                <small>{dark ? 'On' : 'Off'}</small>
              </button>
            </div>
          </section>
        </div>
      )}

      <style>{`
        @keyframes blink{0%,100%{opacity:1}50%{opacity:0.3}}
        .mobile-bottom-nav{display:none;position:fixed;bottom:0;left:0;right:0;z-index:998;height:62px;background:var(--white,white);border-top:1px solid rgba(0,0,0,.08);box-shadow:0 -4px 20px rgba(0,0,0,.08);grid-template-columns:repeat(6,1fr);align-items:center;padding-bottom:env(safe-area-inset-bottom,0px)}
        .mobile-more-button{border:0;background:transparent;color:inherit;font:inherit;cursor:pointer}
        .mobile-more-backdrop{position:fixed;inset:0;z-index:997;background:rgba(0,0,0,.42);display:flex;align-items:flex-end}
        .mobile-more-panel{width:100%;max-height:min(72vh,620px);overflow-y:auto;background:var(--white,white);color:var(--text-dark);border-radius:20px 20px 0 0;padding:20px 18px calc(82px + env(safe-area-inset-bottom,0px));box-shadow:0 -12px 36px rgba(0,0,0,.2)}
        [data-theme='dark'] .mobile-more-panel{background:#102b19;color:#f2f7f2}
        .mobile-more-heading{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;font-size:1rem}
        .mobile-more-heading button{border:0;background:transparent;color:inherit;padding:6px;display:flex;cursor:pointer}
        .mobile-more-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
        .mobile-more-link{min-height:76px;border:1px solid rgba(100,120,100,.18);border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:7px;text-align:center;text-decoration:none;color:inherit;font-size:.72rem;font-weight:650;padding:8px}
        .mobile-more-link svg{color:var(--brand-mid)}\n        .mobile-more-action{font-family:var(--font-body);background:transparent;cursor:pointer}\n        .mobile-more-action small{font-size:.62rem;font-weight:700;opacity:.65;line-height:1}
        [data-theme='dark'] .mobile-more-link svg{color:var(--gold)}
        [data-theme='dark'] .mobile-bottom-nav{background:rgba(10,38,18,.96);border-top-color:rgba(255,255,255,.1)}
        .mobile-bottom-item{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;text-decoration:none;height:100%;transition:color .15s}
        @media(max-width:960px){.desktop-nav{display:none!important}.mobile-bottom-nav{display:grid!important}body{padding-bottom:62px}}
        @media(min-width:961px){.mobile-bottom-nav{display:none!important}}
      `}</style>
    </>
  )
}