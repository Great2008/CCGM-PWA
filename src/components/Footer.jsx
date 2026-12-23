import { Link } from 'react-router-dom'
import { useHomepageContent } from '../hooks/useContent'
import { Home, Clapperboard, Calendar, Info, FileText, Newspaper, BookOpen, Music, Sunrise, MessageCircle, Image as ImageIcon, MapPin, Phone, Mail, HeartHandshake } from 'lucide-react'

export default function Footer() {
  const { data: hp } = useHomepageContent()
  const year = new Date().getFullYear()
  return (
    <footer style={{ background:'#000000', color:'white', paddingTop:56, paddingBottom:24 }}>
      <div className="container">
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))', gap:36, marginBottom:44 }}>
          {/* Brand */}
          <div>
            <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:16 }}>
              <picture><source srcSet="/logo-sm.webp" type="image/webp" /><img src="/logo.webp" alt="CCG World" width={52} height={52} style={{ width:52, height:52, objectFit:'contain', flexShrink:0, filter:'drop-shadow(0 2px 6px rgba(0,0,0,0.3))' }} /></picture>
              <div>
                <div style={{ fontFamily:'var(--font-display)', fontWeight:900, fontSize:'1.05rem' }}>CCG <span style={{ color:'var(--gold)' }}>World</span></div>
                <div style={{ fontSize:'0.6rem', letterSpacing:'0.18em', color:'rgba(255,255,255,0.62)', textTransform:'uppercase', marginTop:1 }}>God First</div>
              </div>
            </div>
            <p style={{ fontSize:'0.88rem', color:'rgba(255,255,255,0.62)', lineHeight:1.8 }}>
              A Christian community committed to worship, growth, and service in the name of Jesus Christ.
            </p>
          </div>
          {/* Links */}
          <div>
            <h2 style={{ fontFamily:'var(--font-display)', fontSize:'1rem', marginBottom:16, color:'var(--gold)' }}>Navigate</h2>
            {[['/', 'Home', Home],['/sermons','Sermons',Clapperboard],['/events','Events',Calendar],['/about','About',Info],['/blog','Blog',FileText],['/newsletter','The Chronicle',Newspaper],['/bible','Bible',BookOpen],['/hymnal','Hymnal',Music],['/devotional','Devotional',Sunrise],['/timeline','Timeline',MessageCircle],['/gallery','Gallery',ImageIcon]].map(([to,label,Icon])=>(
              <Link key={to} to={to} style={{ display:'flex', alignItems:'center', gap:9, color:'rgba(255,255,255,0.72)', fontSize:'0.86rem', marginBottom:9, transition:'color 0.2s' }}
              onMouseEnter={e=>e.currentTarget.style.color='white'} onMouseLeave={e=>e.currentTarget.style.color='rgba(255,255,255,0.72)'}><Icon size={16} strokeWidth={1.9} /> {label}</Link>
            ))}
          </div>
          {/* Programs */}
          <div>
            <h2 style={{ fontFamily:'var(--font-display)', fontSize:'1rem', marginBottom:16, color:'var(--gold)' }}>Weekly Programs</h2>
            {hp.serviceTimes.map(({day,name,time})=>(
              <div key={day} style={{ marginBottom:10 }}>
                <div style={{ fontSize:'0.72rem', fontWeight:700, color:'rgba(255,255,255,0.85)', letterSpacing:'0.08em', textTransform:'uppercase' }}>{day}</div>
                <div style={{ fontSize:'0.86rem', color:day==='Saturday'?'var(--gold)':'var(--brand-glow)', fontWeight:day==='Saturday'?700:400 }}>{name}{time?` · ${time}`:''}</div>
              </div>
            ))}
          </div>
          {/* Contact */}
          <div>
            <h2 style={{ fontFamily:'var(--font-display)', fontSize:'1rem', marginBottom:16, color:'var(--gold)' }}>Get In Touch</h2>
            {[hp.contact?.address&&[MapPin,hp.contact.address], hp.contact?.phone&&[Phone,hp.contact.phone], hp.contact?.email&&[Mail,hp.contact.email]].filter(Boolean).map(([Icon,text])=>(
              <div key={text} style={{ display:'flex', gap:10, marginBottom:11, alignItems:'flex-start' }}>
                <Icon size={17} style={{ marginTop:3, flexShrink:0, color:'var(--gold)' }} />
                <span style={{ fontSize:'0.86rem', color:'rgba(255,255,255,0.62)', lineHeight:1.5 }}>{text}</span>
              </div>
            ))}
            {!hp.contact?.address&&!hp.contact?.phone&&<p style={{ fontSize:'0.8rem', color:'rgba(255,255,255,0.62)', fontStyle:'italic' }}>Contact info</p>}
            <Link to="/contact" style={{ display:'inline-block', marginTop:14, border:'1.5px solid var(--gold)', color:'var(--gold)', padding:'8px 22px', borderRadius:30, fontSize:'0.78rem', fontWeight:700, letterSpacing:'0.08em', textTransform:'uppercase' }}><HeartHandshake size={15} style={{verticalAlign:'middle',marginRight:6}} /> Prayer Request</Link>
          </div>
        </div>
        <div style={{ borderTop:'1px solid rgba(255,255,255,0.08)', paddingTop:18, display:'flex', justifyContent:'space-between', alignItems:'center', flexWrap:'wrap', gap:10 }}>
          <p style={{ fontSize:'0.78rem', color:'rgba(255,255,255,0.62)' }}>© {year} CCG World — CCG World. All rights reserved.</p>
          <div style={{ display:'flex', alignItems:'center', flexWrap:'wrap', gap:14 }}>
            <Link to="/terms" style={{ fontSize:'0.78rem', color:'rgba(255,255,255,0.72)', textDecoration:'underline' }}>Terms of Use</Link>
            <Link to="/privacy" style={{ fontSize:'0.78rem', color:'rgba(255,255,255,0.72)', textDecoration:'underline' }}>Privacy Policy</Link>
            <Link to="/cookies" style={{ fontSize:'0.78rem', color:'rgba(255,255,255,0.72)', textDecoration:'underline' }}>Cookies</Link>
          </div>
        </div>
      </div>
    </footer>
  )
}
