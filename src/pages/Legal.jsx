import { useLocation, Link } from 'react-router-dom'
import SEO from '../components/SEO'

// Terms of Use, Privacy Policy and Cookies — one page, three addresses (/terms, /privacy, /cookies).
// These are drafts written from how the app works today. The church should read and approve them
// (and update LAST_UPDATED) before the Play Store submission.
const LAST_UPDATED = '23 December 2026'
const CONTACT = 'support@ccgworld.org'

const DOCS = {
  '/privacy': {
    title: 'Privacy Policy',
    description: 'How CCG World collects, uses and protects your information.',
    intro: 'CCG World is run by the Christian Church Of God Mission (CCGM), 131 Ahoada Road, Omoku, Rivers State, Nigeria. This policy explains what information the website and app collect and how it is used.',
    sections: [
      ['What we collect', [
        'Account details: your name, email address and password. Passwords are handled by our sign-in provider and are never visible to us.',
        'Optional profile details you choose to add, such as a photo, phone number, church branch or title.',
        'Things you post or save: prayer requests, Timeline posts and comments, live chat messages, sermon notes and RSVPs. Notes are private unless you choose to share them.',
        'Event details: names and contact details used for tickets, meal check-in and confirmations.',
        'Notifications: if you allow them, a token that lets us send notifications to your device.',
        'Basic usage statistics (pages viewed, device type) collected without advertising trackers.',
        'Messages you send us by email or the contact form.',
      ]],
      ['How we use it', [
        'To run your account and show your content as you intend.',
        'To send sign-in codes, confirmations and church announcements.',
        'To keep the community safe: reports, moderation and suspensions are handled by designated church staff, who can see account details and content for this purpose.',
        'To improve the website and app.',
      ]],
      ['Who we share it with', [
        'We do not sell your information.',
        'We use trusted providers to run the service: Supabase (database and sign-in), Vercel (hosting and statistics), Resend (email), YouTube (video) and, if you choose to translate a page, Google Translate.',
        'Content you post publicly, such as Timeline posts and live chat messages, can be seen by others as shown on the page where you post it.',
      ]],
      ['Your choices', [
        'You can edit your profile and turn notifications off at any time.',
        'You can delete your account in Profile → Delete account. This removes your account and the personal information attached to it.',
        `You can also ask us for a copy of your information or its removal by emailing ${CONTACT}.`,
      ]],
      ['Children', ['CCG World is not directed at children under 13, and we do not knowingly collect their information. If you believe a child has created an account, please contact us.']],
      ['Security', ['We use reasonable measures to protect your information, including access controls on staff accounts. No online service can be completely secure.']],
      ['Changes and contact', [`We may update this policy and will change the date above when we do. Questions: ${CONTACT}.`]],
    ],
  },
  '/terms': {
    title: 'Terms of Use',
    description: 'The terms for using the CCG World website and app.',
    intro: 'By using CCG World you agree to these terms. If you do not agree, please do not use the service.',
    sections: [
      ['Your account', [
        'Give accurate information and keep your password private. You are responsible for activity on your account.',
        'Staff may suspend or remove accounts that break these terms or the community guidelines.',
      ]],
      ['Community rules', ['All posts, comments and messages must follow our Community Guidelines. Content that is abusive, unlawful, misleading or unsuitable for a church community may be removed.']],
      ['Your content', [
        'You keep ownership of what you post. You allow CCG World to display it within the service as you intend.',
        'Do not post anything you do not have the right to share.',
      ]],
      ['Church content', ['Sermons, devotionals, newsletters and other material published by CCGM remain the property of CCGM or their original authors. Scripture is from the King James Version. Please share links rather than copying whole works.']],
      ['No guarantees', ['The service is provided as it is. We work to keep it running but cannot promise it will always be available or error-free. Spiritual and other information on the service is for encouragement and is not professional advice.']],
      ['Changes and contact', [`We may update these terms and will change the date above when we do. Questions: ${CONTACT}.`]],
    ],
  },
  '/cookies': {
    title: 'Cookies',
    description: 'The cookies and browser storage CCG World uses.',
    intro: 'Cookies and similar browser storage help the site work and remember your choices. We do not use advertising cookies.',
    sections: [
      ['What we store', [
        'Sign-in: keeps you signed in. Needed for your account to work.',
        'Preferences: your theme (light or dark), language choice and whether you have seen the welcome screen.',
        'Offline content: parts of the Bible, hymnal and devotionals, and drafts of your notes, are saved on your device so they work without internet.',
        'Third parties: YouTube videos and Google Translate may set their own cookies when you use them.',
      ]],
      ['Your control', ['You can clear or block cookies and site storage in your browser settings. Some features, such as staying signed in, will not work if you do.']],
      ['Contact', [`Questions: ${CONTACT}.`]],
    ],
  },
}

export default function Legal() {
  const { pathname } = useLocation()
  const path = pathname.replace(/\/+$/, '')
  const doc = DOCS[path] || DOCS['/privacy']
  return (
    <>
      <SEO title={doc.title} description={doc.description} path={path in DOCS ? path : '/privacy'} />
      <section style={{ background:'linear-gradient(135deg,var(--brand-deep),var(--brand-mid))', color:'white', padding:'clamp(110px,14vw,150px) 5% clamp(40px,6vw,60px)' }}>
        <div style={{ maxWidth:760, margin:'0 auto' }}>
          <h1 style={{ fontFamily:'var(--font-display)', fontWeight:900, fontSize:'clamp(2rem,6vw,3rem)', margin:0 }}>{doc.title}</h1>
          <p style={{ margin:'10px 0 0', color:'rgba(255,255,255,0.75)', fontSize:'0.9rem' }}>Last updated {LAST_UPDATED}</p>
        </div>
      </section>
      <section style={{ padding:'clamp(32px,5vw,56px) 5%' }}>
        <div style={{ maxWidth:760, margin:'0 auto', color:'var(--text-dark)', lineHeight:1.75 }}>
          <p style={{ fontSize:'1.02rem', marginTop:0 }}>{doc.intro}</p>
          {doc.sections.map(([heading, items]) => (
            <div key={heading} style={{ marginTop:28 }}>
              <h2 style={{ fontFamily:'var(--font-display)', fontSize:'1.3rem', margin:'0 0 8px' }}>{heading}</h2>
              {items.length === 1
                ? <p style={{ margin:0 }}>{items[0]}</p>
                : <ul style={{ margin:0, paddingLeft:22 }}>{items.map(t => <li key={t} style={{ marginBottom:6 }}>{t}</li>)}</ul>}
            </div>
          ))}
          <p style={{ marginTop:36, fontSize:'0.9rem', color:'var(--text-light)' }}>
            See also: {Object.entries(DOCS).filter(([p]) => p !== path).map(([p, d], i) => <span key={p}>{i ? ' · ' : ''}<Link to={p} style={{ textDecoration:'underline' }}>{d.title}</Link></span>)} · <Link to="/guidelines" style={{ textDecoration:'underline' }}>Community Guidelines</Link>
          </p>
        </div>
      </section>
    </>
  )
}
