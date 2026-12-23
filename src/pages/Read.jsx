import { Link } from 'react-router-dom'
import SEO from '../components/SEO'

const TILES = [
  { to: '/bible', icon: '📖', label: 'Bible', sub: 'Read Scripture' },
  { to: '/hymnal', icon: '🎵', label: 'Hymnal', sub: 'Hymns & sacred songs' },
  { to: '/devotional', icon: '🌅', label: 'Daily Word', sub: 'Daily devotional readings' },
  { to: '/blog', icon: '📝', label: 'Blog', sub: 'Articles & reflections' },
  { to: '/newsletter#subscribe', icon: '📰', label: 'The Chronicle', sub: 'CCG World publication' },
  { to: '/sermons', icon: '🎙️', label: 'Sermons', sub: 'Watch & listen to messages' },
]

export default function Read() {
  return (
    <div>
      <SEO title="Read" description="Explore the Bible, Hymnal, Daily Word, Blog, The Chronicle and sermons on CCG World." path="/read" />
      <style>{`
        @media(max-width:768px){.read-hero{padding-left:16px!important;padding-right:16px!important;}}
        .read-tile{transition:transform .2s,box-shadow .2s;}
        .read-tile:hover{transform:translateY(-4px);box-shadow:0 10px 28px rgba(0,0,0,.12);}
        [data-theme="dark"] .read-tile{background:var(--white)!important;border-color:#304534!important;}
      `}</style>
      <div className="read-hero" style={{
        background: 'linear-gradient(160deg,rgba(10,38,18,0.93) 0%,rgba(22,100,52,0.87) 55%,rgba(22,163,74,0.45) 100%),url("https://images.unsplash.com/photo-1504052434569-70ad5836ab65?w=1600&q=80") center/cover no-repeat',
        padding: 'clamp(90px,14vw,130px) 5% 32px',
        textAlign: 'center',
      }}>
        <span className="section-label" style={{color:'var(--gold)'}}>Scripture & Publications</span>
        <h1 style={{fontFamily:'var(--font-display)',fontWeight:900,fontSize:'clamp(2rem,5vw,3rem)',color:'white',margin:'8px 0 12px'}}>📚 Read</h1>
        <p style={{color:'rgba(255,255,255,0.85)',margin:'0 auto',maxWidth:500,fontSize:'0.95rem'}}>Explore Scripture, grow through daily reading, and discover the written voice of CCG World.</p>
      </div>
      <div style={{maxWidth:900,margin:'0 auto',padding:'28px 16px 60px'}}>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(220px,1fr))',gap:18}}>
          {TILES.map(t=>(
            <Link key={t.to} to={t.to} style={{textDecoration:'none'}}>
              <div className="read-tile" style={{
                background:'white',borderRadius:16,padding:'24px 20px',textAlign:'center',
                borderTop:'4px solid var(--brand-light)',boxShadow:'0 2px 12px rgba(0,0,0,0.06)',
                height:'100%',borderLeft:'1px solid rgba(0,0,0,0.04)',borderRight:'1px solid rgba(0,0,0,0.04)',borderBottom:'1px solid rgba(0,0,0,0.04)',
              }}>
                <div style={{fontSize:'2rem',marginBottom:10}}>{t.icon}</div>
                <div style={{fontFamily:'var(--font-display)',fontWeight:700,fontSize:'1.05rem',color:'var(--brand-deep)',marginBottom:4}}>{t.label}</div>
                <div style={{fontSize:'0.8rem',color:'var(--text-light)'}}>{t.sub}</div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  )
}
