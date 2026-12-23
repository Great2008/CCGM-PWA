import { Link } from 'react-router-dom'
import { useState, useEffect } from 'react'
import { useHomepageContent, useSermonsContent, useEventsContent } from '../hooks/useContent'
import supabase from '../lib/supabase'
import { getSiteSetting, setSiteSettingCache } from '../lib/siteSettings'
import AppDownloadBanner from '../components/AppDownloadBanner'
import DailyVerseBanner from '../components/DailyVerseBanner'
import SEO from '../components/SEO'

// Hero rule (Nigeria time, WAT) — the same on every day of the week:
//   morning 6am–3pm · evening 3pm–6pm · night 6pm–6am, each with its own picture (saved in the repo).
//   The picture shows with today's date and a message (edit them in Admin → Homepage → Hero).
//   Messages: Mon–Fri have morning, evening and night texts. Sat & Sun keep their morning text until 6pm,
//   then switch to their night text. After midnight the night text is still the previous evening's.
//   Saturday & Sunday use the same pictures unless a picture link is set in Admin → Homepage → Hero.
// If an image uses another extension (.png/.jpg), change it here. Text colour must suit each picture.
const HERO_IMG   = { morning: '/hero/morning.webp', evening: '/hero/evening.webp', night: '/hero/night.webp' }
const HERO_COLOR = { morning: '#1f3a2a', evening: '#4a2a45', night: '#ffffff' }
// Used until a message is saved in Admin → Homepage → Hero.
const DEFAULT_MESSAGES = {
  morning: {
    Mon: "May the Lord go before you this week, open new doors, and give you the strength to accomplish great things.",
    Tue: "God is working behind the scenes. Trust His timing, walk in faith, and never give up on His promises.",
    Wed: "May God's wisdom guide your decisions, His peace guard your heart, and His grace sustain you today.",
    Thu: "Your present challenges are not greater than God's power. Keep believing; your testimony is on the way.",
    Fri: "May the goodness of God surround you, His favour distinguish you, and His blessings overflow in your life.",
    Sat: "Rest in God's promises. He who began a good work in you is faithful to bring it to completion.",
    Sun: "May this new week be filled with fresh grace, renewed strength, divine encounters, and abundant blessings.",
  },
  evening: {
    Mon: "As the sun goes down, may God's grace renew your strength, quiet every worry, and fill your heart with peace. Rest knowing He is watching over you.",
    Tue: "As evening falls, remember that God is working even when you cannot see it. Let go of today's worries and trust Him with tomorrow.",
    Wed: "As the day comes to an end, may God's peace settle your heart, His love surround your home, and His presence give you sweet rest tonight.",
    Thu: "As night approaches, remember that no challenge is greater than God's power. Keep your faith alive; your story is still unfolding.",
    Fri: "As the week draws to a close, give thanks for God's faithfulness. May He refresh your soul, restore your strength, and fill your night with peace.",
  },
  night: {
    Mon: "Today has come to an end, and another night is here. Whatever the day has brought, remember that God's grace has carried you this far. Let go of your worries, trust His plans, and rest in the assurance that He is watching over you.",
    Tue: "Another day is behind you, and a peaceful night lies ahead. May every burden on your heart be lifted, every anxious thought be calmed, and God's unfailing love give you peace tonight.",
    Wed: "The day is over, but God's faithfulness never ends. Take a moment to appreciate how far He has brought you. May His presence fill your home, protect your loved ones, and grant you refreshing rest.",
    Thu: "As another night begins, remember that a delay is not a denial, and a difficult day is not the end of your story. Keep trusting God. He is still working things together for your good.",
    Fri: "The week is gradually coming to a close. Whatever you accomplished or could not accomplish, give thanks to God. May He restore your strength, renew your joy, and prepare you for greater testimonies.",
    Sat: "Another Sabbath day has drawn to a close. May the blessings of God's presence remain with you. As you enter this new night, may your heart be filled with gratitude, your mind with peace, and your home with His love.",
    Sun: "A new week is approaching, and tonight is a beautiful opportunity to place it all in God's hands. May He go ahead of you, open the right doors, order your steps, and make the coming week a season of testimonies.",
  },
}
// Soft dark shadow behind white text on the night picture.
const NIGHT_GLOW = '0 2px 12px rgba(0,0,25,0.85), 0 0 26px rgba(0,0,30,0.6)'
// Soft white halo behind dark text so it stays readable over leaves, sky and water (no overlay on the photo).
const GLOW = '0 0 10px rgba(255,255,255,0.95), 0 0 22px rgba(255,255,255,0.8), 0 0 40px rgba(255,255,255,0.55)'
const watDay  = (d) => new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Africa/Lagos' }).format(d)
const watHour = (d) => Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Africa/Lagos' }).format(d))
const watDate = (d) => new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'Africa/Lagos' }).format(d)

export default function Home() {
  const { data: hp } = useHomepageContent()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60000) // flips at midnight WAT even if the page stays open
    return () => clearInterval(t)
  }, [])
  const day = watDay(now)                                    // calendar day in WAT
  const hour = watHour(now)
  const period = (hour >= 18 || hour < 1) ? 'night' : hour >= 15 ? 'evening' : 'morning'
  // After midnight the night text still belongs to the evening before (Sunday's night text at 1am Monday).
  const textDay = (period === 'night' && hour < 6) ? watDay(new Date(now.getTime() - 86400000)) : day
  const weekendText = textDay === 'Sat' || textDay === 'Sun'
  const slot = (period === 'evening' && weekendText) ? 'morning' : period // weekend text keeps its morning message until 6pm
  const saved = ((hp.hero.msgs || {})[slot] || {})[textDay] ?? (slot === 'morning' ? (hp.hero.dayMessages || {})[textDay] : undefined)
  const dayMessage = (saved === undefined ? ((DEFAULT_MESSAGES[slot] || {})[textDay] || '') : saved).trim()
  const cardMode = true
  const tc = HERO_COLOR[period]
  const glow = period === 'night' ? NIGHT_GLOW : GLOW
  const weekendDay = day === 'Sat' || day === 'Sun'
  const link = ((weekendDay ? (period === 'night' ? hp.hero.themeNightImage : hp.hero.themeImage) : '') || '').trim()
  const poster = !!link   // a picture set in Admin for Sat/Sun is shown as it is: no date or message on top of it
  const heroImg = (link || HERO_IMG[period]).replace(/"/g, '%22')
  const { data: liveSermons } = useSermonsContent()
  const { data: liveEvents }  = useEventsContent()
  const [liveData, setLiveData]     = useState(null)
  const [activeProg, setActiveProg] = useState(null) // active programme or null

  useEffect(() => {
    getSiteSetting('live').then(value => setLiveData(value || null))
    const sub = supabase.channel('home-live')
      .on('postgres_changes', { event:'UPDATE', schema:'public', table:'site_settings', filter:'key=eq.live' },
        payload => { setLiveData(payload.new.value); setSiteSettingCache('live', payload.new.value) })
      .subscribe()
    return () => supabase.removeChannel(sub)
  }, [])

  // Fetch active programme for homepage banner
  useEffect(() => {
    supabase.from('programmes').select('id,title,theme,start_date,end_date,venue')
      .eq('is_active', true).limit(1).maybeSingle()
      .then(({ data }) => setActiveProg(data || null))
    const sub = supabase.channel('home-prog')
      .on('postgres_changes', { event:'*', schema:'public', table:'programmes' },
        async () => {
          const { data } = await supabase.from('programmes')
            .select('id,title,theme,start_date,end_date,venue')
            .eq('is_active', true).limit(1).maybeSingle()
          setActiveProg(data || null)
        })
      .subscribe()
    return () => supabase.removeChannel(sub)
  }, [])

  const isLive = liveData?.isLive

  // Use live Supabase data if available, fall back to mock data
  const latestSermon   = liveSermons[0]  || null
  const upcomingEvents = liveEvents.slice(0, 3)

  return (
    <>
      <SEO title="Home" description="Welcome to CCG World — Christian Church Of God Mission. Worship, read the Word, connect with the church family and access Lampstand." path="/" />
      {hp.announcement?.show && hp.announcement?.text && <div style={{background:'var(--gold)',color:'var(--green-deep)',textAlign:'center',padding:'12px 20px',fontWeight:700}}>{hp.announcement.text}</div>}

      {/* Keep the live site's greeting image, date/message behaviour, colours and Nigeria-time schedule unchanged. */}
      <section className="artifact-greeting" style={{
        minHeight:'100vh',background:'url("' + heroImg + '") center/cover no-repeat #0a2612',
        display:'flex',alignItems:poster?'flex-end':'center',justifyContent:'center',textAlign:'center',
        padding:poster?'120px 20px 90px':'clamp(230px,33vh,310px) 20px 80px',position:'relative',overflow:'hidden',
        marginTop:hp.announcement?.show?44:0,
      }}>
        <div style={{position:'absolute',top:0,left:0,right:0,height:150,background:'linear-gradient(to bottom,rgba(8,28,18,.55),rgba(8,28,18,0))',pointerEvents:'none'}} />
        <div style={{position:'absolute',right:'-2%',bottom:'2%',fontSize:'clamp(8rem,20vw,22rem)',color:'transparent',lineHeight:1,pointerEvents:'none'}}>✝</div>
        <div style={{position:'relative',maxWidth:780,width:'100%'}}>
          {!poster && <div style={{margin:'0 auto 40px',maxWidth:600}}>
            <div style={{fontWeight:900,fontSize:'clamp(2.6rem,11vw,4.6rem)',color:tc,lineHeight:1.1,marginBottom:14,textShadow:glow}}>{watDate(now)}</div>
            {dayMessage && <div style={{fontWeight:700,fontSize:'clamp(1.05rem,3.7vw,1.6rem)',color:tc,lineHeight:1.5,textShadow:glow}}>{dayMessage}</div>}
          </div>}
          <div className="artifact-hero-actions">
            <Link to="/sermons" className="btn btn-gold">🎙 Latest Sermon</Link>
            <Link to={hp.hero.ctaLink||'/events'} className="btn btn-outline-white artifact-hero-secondary">{hp.hero.ctaText}</Link>
          </div>
          {activeProg && <Link to="/programme" className="artifact-programme">
            <span style={{fontSize:'1.8rem'}}>📅</span><span style={{flex:1,minWidth:150}}><small>⭐ Special Event — Now On</small><strong>{activeProg.title}</strong>{activeProg.theme&&<em>“{activeProg.theme}”</em>}{activeProg.venue&&<small>📍 {activeProg.venue}</small>}</span><b>View Programme →</b>
          </Link>}
          <div className="artifact-greeting-status">
            {isLive ? <Link to="/live" className="artifact-live">🔴 We Are Live — Watch Now</Link> : <span className="artifact-service"><i /> 🌟 Divine Service every Saturday</span>}
            <Link to="/live" className="artifact-schedule">📡 View Schedule</Link>
          </div>
        </div>
        {!poster&&<div className="artifact-scroll">Scroll <span>↓</span></div>}
      </section>

      <DailyVerseBanner />

      <div className="artifact-home">
        <section className="artifact-section" id="worship">
          <div className="artifact-heading"><div><small>01 · Worship</small><h2>Come as you are,<br/><em>worship with us.</em></h2></div><Link to="/live">Explore worship →</Link></div>
          <div className="artifact-grid four">
            <Link to="/live" className="artifact-card"><b>◉</b><strong>Live service</strong><span>Every Saturday. Join from anywhere.</span></Link>
            <Link to="/sermons" className="artifact-card"><b>▶</b><strong>Sermons</strong><span>Spirit-filled messages from the Christian Church Of God Mission.</span></Link>
            <Link to="/studio" className="artifact-card"><b>♫</b><strong>Studio</strong><span>Teachings and worship videos, plus ones shared by members.</span></Link>
            <Link to="/sabbath-school" className="artifact-card"><b>✦</b><strong>Sabbath School</strong><span>Weekly Bible lessons for adults and youth.</span></Link>
          </div>
        </section>

        <section
          className="artifact-replay"
          style={{
            position: 'relative',
            isolation: 'isolate',
            overflow: 'hidden',
            background: latestSermon?.thumbnail
              ? `linear-gradient(90deg, rgba(5,24,12,.94) 0%, rgba(5,24,12,.76) 52%, rgba(5,24,12,.28) 100%), url("${latestSermon.thumbnail}") center/cover no-repeat`
              : 'linear-gradient(135deg, #0a2612 0%, #166534 58%, #0b3b24 100%)',
            color: '#fff',
            borderRadius: 22,
            padding: 'clamp(36px,6vw,72px)',
            minHeight: 280,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            justifyContent: 'center',
            gap: 12,
          }}
        >
          <small style={{ color: '#fcd34d', fontWeight: 800, letterSpacing: '.14em', textTransform: 'uppercase' }}>Missed the service?</small>
          <h2 style={{ color: '#fff', margin: 0 }}>
            {latestSermon?.video_url
              ? <>Watch it <em>again.</em></>
              : latestSermon?.audio_url
                ? <>Listen to the <em>message.</em></>
                : <>Explore the <em>message.</em></>}
          </h2>
          <p style={{ color: 'rgba(255,255,255,.88)', maxWidth: 620, margin: 0 }}>
            {latestSermon
              ? <>{latestSermon.title}{latestSermon.preacher ? ` · ${latestSermon.preacher}` : ''}{latestSermon.duration ? ` · ${latestSermon.duration}` : ''}</>
              : 'Catch up on recent messages and highlights from CCGM.'}
          </p>
          {latestSermon?.video_url ? (
            <a href={latestSermon.video_url} target="_blank" rel="noreferrer" className="btn btn-gold" style={{ marginTop: 8 }}>▶ Watch Service Replay</a>
          ) : latestSermon?.audio_url ? (
            <a href={latestSermon.audio_url} target="_blank" rel="noreferrer" className="btn btn-gold" style={{ marginTop: 8 }}>♫ Listen to Sermon</a>
          ) : (
            <Link to="/sermons" className="btn btn-gold" style={{ marginTop: 8 }}>Explore Sermon &amp; Highlights</Link>
          )}
        </section>

        <section className="artifact-section" id="read">
          <div className="artifact-heading"><div><small>02 · Read &amp; reflect</small><h2>The Word, <em>in your pocket.</em></h2></div><Link to="/bible">Explore resources →</Link></div>
          <div className="artifact-grid two">
            <Link to="/bible" className="artifact-card"><b>▤</b><strong>Bible</strong><span>King James Version, offline.</span></Link>
            <Link to="/hymnal" className="artifact-card"><b>♫</b><strong>Hymnal</strong><span>Hymns and lyrics for worship.</span></Link>
            <Link to="/devotional" className="artifact-card"><b>☀</b><strong>Devotional</strong><span>A word for every day.</span></Link>
            <Link to="/newsletter" className="artifact-card"><b>▧</b><strong>The Chronicle</strong><span>Our church publication.</span></Link>
            <Link to="/podcast" className="artifact-card"><b>✧</b><strong>A Moment a Day</strong><span>A short word of encouragement.</span></Link>
            <Link to="/blog" className="artifact-card"><b>✎</b><strong>Blog</strong><span>News and updates.</span></Link>
          </div>
        </section>

        <section className="artifact-section" id="community">
          <div className="artifact-heading"><div><small>03 · Community</small><h2>Stronger <em>together.</em></h2></div><Link to="/timeline">Meet the family →</Link></div>
          <div className="artifact-grid two">
            <Link to="/prayer-wall" className="artifact-card"><b>♡</b><strong>Prayer Wall</strong><span>Share and pray together.</span></Link>
            <Link to="/timeline" className="artifact-card"><b>◎</b><strong>Timeline</strong><span>Connect with members.</span></Link>
            <Link to="/events" className="artifact-card"><b>▦</b><strong>Events</strong><span>Programmes and gatherings.</span></Link>
            <Link to="/find-church" className="artifact-card"><b>⌖</b><strong>Find a Church</strong><span>Branches near you.</span></Link>
          </div>
        </section>

        <section className="artifact-myccg">
          <small>My CCG</small><h2>Everything that's yours,<br/>in one place.</h2>
          <p>Saved verses, RSVPs and tickets, your prayer requests and notifications.</p>
          <Link to="/timeline">Sign in</Link>
        </section>

        <section className="artifact-apps">
          <div><small>Take it with you</small><h2>Lampstand</h2><p>The KJV Bible app with audio, hymns and daily devotionals.</p><a href="https://lampstand.ccgworld.org/" target="_blank" rel="noreferrer">Explore Lampstand ↗</a></div>
          <div className="artifact-play"><b>▣</b><strong>CCG World on Google Play</strong><span>Coming soon.</span></div>
        </section>
      </div>

      <footer className="artifact-footer">
        <div className="artifact-footer-brand">CCG <span>World</span></div>
        <div className="artifact-footer-grid">
          <div><small>Worship</small><Link to="/live">Live</Link><Link to="/sermons">Sermons</Link><Link to="/studio">Studio</Link><Link to="/sabbath-school">Sabbath School</Link></div>
          <div><small>Read</small><Link to="/bible">Bible</Link><Link to="/hymnal">Hymnal</Link><Link to="/devotional">Devotional</Link><Link to="/newsletter">The Chronicle</Link></div>
          <div><small>Community</small><Link to="/prayer-wall">Prayer Wall</Link><Link to="/timeline">Timeline</Link><Link to="/events">Events</Link><Link to="/find-church">Find a Church</Link></div>
          <div><small>About</small><Link to="/about">About us</Link><Link to="/contact">Contact</Link><Link to="/guidelines">Guidelines</Link></div>
        </div>
        <div>131 Ahoada Road, Omoku, Rivers State</div>
        <div className="artifact-footer-bottom"><span>Terms of Use · Privacy Policy · Cookies</span><span>© {new Date().getFullYear()} CCG World</span></div>
      </footer>

      <style>{".artifact-home{max-width:1160px;margin:auto;padding:0 5% 56px;color:var(--text-dark)}.artifact-section{padding:38px 0 0}.artifact-heading{display:flex;justify-content:space-between;align-items:flex-end;gap:14px;margin-bottom:18px}.artifact-heading small,.artifact-replay>small,.artifact-myccg>small,.artifact-apps small{font-size:.68rem;letter-spacing:.16em;text-transform:uppercase;font-weight:800;color:#3f6b4d}.artifact-heading h2,.artifact-replay h2,.artifact-myccg h2,.artifact-apps h2{font-family:var(--font-display);font-size:clamp(1.65rem,4vw,2.3rem);line-height:1.12;margin:7px 0;color:#0a2612}.artifact-heading h2 em,.artifact-replay h2 em{font-weight:400}.artifact-heading>a{font-size:.75rem;font-weight:800;color:var(--brand-mid);white-space:nowrap}.artifact-grid{display:grid;gap:12px}.artifact-grid.four{grid-template-columns:repeat(4,minmax(0,1fr))}.artifact-grid.two{grid-template-columns:repeat(2,minmax(0,1fr))}.artifact-card{background:var(--white);border:1px solid #dcebdf;border-radius:16px;padding:16px;min-height:120px;display:flex;flex-direction:column;gap:5px;text-decoration:none;color:var(--text-dark);box-shadow:var(--shadow-sm);transition:transform .2s}.artifact-card:hover{transform:translateY(-3px)}.artifact-card>b{font-size:1.25rem;color:var(--brand-mid);margin-bottom:5px}.artifact-card>strong{font-family:var(--font-display);font-size:1rem}.artifact-card>span{font-size:.75rem;line-height:1.45;color:var(--text-light)}.artifact-replay{margin:28px 0 0;background:#0a2612;color:white;border-radius:20px;padding:22px;display:flex;flex-direction:column;gap:8px}.artifact-replay>small{color:#fcd34d}.artifact-replay h2{color:white;margin:0}.artifact-replay p{font-size:.85rem;color:#dcebdf;margin:0 0 5px}.artifact-replay>a,.artifact-myccg>a{display:inline-flex;justify-content:center;align-items:center;min-height:46px;padding:0 22px;border-radius:30px;background:#f59e0b;color:#0a2612;text-decoration:none;font-size:.85rem;font-weight:800;align-self:flex-start}.artifact-myccg{margin-top:32px;border:2px solid #f59e0b;background:#fffbeb;border-radius:20px;padding:22px;display:flex;flex-direction:column;align-items:flex-start;gap:9px}.artifact-myccg>small{color:#92400e}.artifact-myccg h2{font-size:1.55rem}.artifact-myccg p{font-size:.88rem;line-height:1.55;color:#3f2d0a;margin:0}.artifact-myccg>a{background:#0a2612;color:white}.artifact-apps{margin-top:28px;background:var(--white);border:1px solid #dcebdf;border-radius:18px;padding:20px;display:flex;align-items:center;justify-content:space-between;gap:20px}.artifact-apps h2{margin:5px 0;font-size:1.7rem}.artifact-apps p{font-size:.82rem;color:var(--text-mid);margin:0 0 8px}.artifact-apps a{font-size:.8rem;color:var(--brand-mid);font-weight:800}.artifact-play{display:flex;flex-direction:column;align-items:center;gap:5px;text-align:center;font-size:.75rem;color:var(--text-mid)}.artifact-play>b{font-size:1.5rem;color:var(--brand-mid)}.artifact-play>strong{color:var(--text-dark)}.artifact-footer{background:#0a2612;color:#dcebdf;padding:30px 5%;display:flex;flex-direction:column;gap:18px}.artifact-footer-brand{font:900 1.45rem var(--font-display);color:white}.artifact-footer-brand span{color:#f59e0b}.artifact-footer-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;font-size:.8rem;line-height:1.9}.artifact-footer-grid small{display:block;color:#fcd34d;font-weight:800;letter-spacing:.14em;text-transform:uppercase}.artifact-footer-grid a{display:block;color:#dcebdf;text-decoration:none}.artifact-footer-bottom{border-top:1px solid rgba(255,255,255,.15);padding-top:14px;display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;font-size:.7rem;color:#b9d6c3}.artifact-greeting-actions{display:flex;justify-content:center;gap:12px;flex-wrap:wrap}.artifact-hero-secondary{background:rgba(255,255,255,.92)!important;color:#1f3a2a!important;border-color:rgba(255,255,255,.92)!important}.artifact-programme{display:flex;align-items:center;gap:13px;text-align:left;text-decoration:none;color:white;background:linear-gradient(135deg,rgba(180,83,9,.88),rgba(217,119,6,.82));border:1px solid rgba(251,191,36,.45);border-radius:16px;padding:15px 18px;margin-top:24px}.artifact-programme small,.artifact-programme strong,.artifact-programme em{display:block}.artifact-programme small{font-size:.65rem;color:rgba(255,255,255,.8)}.artifact-programme strong{font-family:var(--font-display);font-size:1rem}.artifact-programme em{font-size:.8rem;color:rgba(255,255,255,.8)}.artifact-programme>b{font-size:.75rem;white-space:nowrap}.artifact-greeting-status{margin-top:38px;display:flex;justify-content:center;gap:10px;flex-wrap:wrap}.artifact-service,.artifact-live,.artifact-schedule{display:inline-flex;align-items:center;gap:8px;border-radius:30px;padding:10px 17px;text-decoration:none;font-size:.78rem;font-weight:800}.artifact-service{background:rgba(15,40,28,.82);color:white}.artifact-service i{width:8px;height:8px;background:#ff4444;border-radius:50%}.artifact-live{background:#dc2626;color:white}.artifact-schedule{background:rgba(255,255,255,.92);color:#1f3a2a}.artifact-scroll{position:absolute;bottom:24px;left:50%;transform:translateX(-50%);font-size:.7rem;letter-spacing:.16em;color:rgba(255,255,255,.65)}.artifact-scroll span{display:block;text-align:center}.artifact-home a:focus-visible,.artifact-footer a:focus-visible{outline:3px solid #f59e0b;outline-offset:3px}@media(max-width:850px){.artifact-grid.four{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:600px){.artifact-home{padding:0 20px 42px}.artifact-greeting-actions{flex-direction:column;align-items:center}.artifact-greeting-actions a{width:100%;max-width:280px;justify-content:center}.artifact-greeting-status{flex-direction:column;align-items:center}.artifact-service,.artifact-live,.artifact-schedule{width:100%;max-width:280px;justify-content:center}.artifact-programme{align-items:flex-start}.artifact-programme>b{display:none}.artifact-section{padding-top:34px}.artifact-heading{align-items:flex-start}.artifact-heading h2{font-size:1.55rem}.artifact-heading>a{font-size:.67rem;margin-top:20px}.artifact-grid.four,.artifact-grid.two{grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.artifact-card{padding:14px;min-height:118px}.artifact-card>strong{font-size:.92rem}.artifact-card>span{font-size:.68rem}.artifact-replay{padding:20px}.artifact-replay>a,.artifact-myccg>a{width:100%;align-self:stretch}.artifact-apps{align-items:flex-start;flex-direction:column}.artifact-play{flex-direction:row;text-align:left}.artifact-footer{padding:28px 20px}.artifact-footer-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}}[data-theme='dark'] .artifact-card,[data-theme='dark'] .artifact-apps{background:var(--white);border-color:#304534}[data-theme='dark'] .artifact-card>span,[data-theme='dark'] .artifact-apps p{color:var(--text-mid)}[data-theme='dark'] .artifact-myccg{background:#292315;border-color:#8a682c}[data-theme='dark'] .artifact-myccg h2{color:#f6e7bf}[data-theme='dark'] .artifact-myccg p{color:#e8d9b5}"}</style>
    </>
  )
}
