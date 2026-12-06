// One list of titles + descriptions for the main pages. Used in two places:
//  1. scripts/seo-pages.mjs  — at build time, writes a ready-made HTML file for each page below, so Google
//     reads the right title/description straight away (the app itself only fills them in with JavaScript).
//  2. src/components/RouteSEO.jsx — for pages that don't set their own <SEO> (Hymnal, Programme, Guidelines).
// Keep these in step with the <SEO> text inside each page file. To change a page's search description,
// edit it here (and in the page file if it has its own <SEO>), then redeploy.
export const SITE_URL  = 'https://www.ccgworld.org'
export const SITE_NAME = 'CCG World'

export const SEO_ROUTES = {
  '/sermons':          { title: 'Sermons',             description: 'Watch and listen to CCG World sermons. Spirit-filled messages from the Christian Church Of God Mission.' },
  '/events':           { title: 'Events',              description: 'Upcoming events at CCG World — Christian Church Of God Mission. Programmes, services and special gatherings.' },
  '/about':            { title: 'About Us',            description: 'Learn about the Christian Church Of God Mission — our history, mission, vision and values. Rooted in the Word, growing in grace, reaching the world.' },
  '/contact':          { title: 'Contact Us',          description: 'Get in touch with CCG World — Christian Church Of God Mission. Send a prayer request, general inquiry or find out how to get involved.' },
  '/gallery':          { title: 'Gallery',             description: 'Photos and memories from CCG World church events, services and programmes.' },
  '/blog':             { title: 'Blog',                description: 'Read the latest articles, news and updates from CCG World — Christian Church Of God Mission.' },
  '/newsletter':       { title: 'The Chronicle',       description: 'Read past issues of the CCG World Chronicle, and subscribe to get future issues straight to your inbox.' },
  '/bible':            { title: 'Bible',               description: 'Read the full King James Version Bible online and offline. CCG World — Christian Church Of God Mission.' },
  '/hymnal':           { title: 'Hymnal',              description: 'Sing along with the CCG World Hymnal and Sacred Songs — hymns and lyrics for worship, available online and offline.' },
  '/devotional':       { title: 'Daily Devotional',    description: "Daily devotionals from CCG World. Start each day with God's Word — 365 devotionals available offline." },
  '/podcast':          { title: 'A Moment a Day',      description: 'Start your day with a word of faith, hope, and encouragement.' },
  '/divine-service':   { title: 'Divine Service',      description: 'Sabbath School, Sermons, Hymnal, Bible, and the Ten Commandments — all in one place.' },
  '/ten-commandments': { title: 'The Ten Commandments', description: 'Exodus 20:1-17, King James Version.' },
  '/timeline':         { title: 'Community Timeline',  description: 'CCG World Community Timeline — connect with members of the Christian Church Of God Mission worldwide.' },
  '/live':             { title: 'Live Service',        description: 'Watch CCG World live services online. Join us every Saturday for worship — Christian Church Of God Mission.' },
  '/sabbath-school':   { title: 'Sabbath School',      description: "CCG World Sabbath School — weekly Bible lessons for adults and youth. Study God's Word every Saturday." },
  '/find-church':      { title: 'Find a Church',       description: 'Find a CCG World church branch near you. Locate Christian Church Of God Mission branches worldwide.' },
  '/prayer-wall':      { title: 'Prayer Wall',         description: 'Submit and pray for prayer requests on the CCG World Prayer Wall. Believers standing together in faith.' },
  '/studio':           { title: 'Studio',              description: 'CCG World Studio — sermons, teachings and worship videos from the Christian Church Of God Mission YouTube channel.' },
  '/programme':        { title: 'Programme',           description: 'See the full programme, daily agenda and sessions for CCG World gatherings, and RSVP to attend.' },
  '/guidelines':       { title: 'Community Guidelines', description: 'Community guidelines for the CCG World Timeline and Prayer Wall — keeping our Christian community respectful, safe and God-honouring.' },
}
