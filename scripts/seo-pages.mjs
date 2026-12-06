// scripts/seo-pages.mjs — runs after `vite build` (see package.json "build").
// The app is a single-page app: every address starts from the same index.html, and each page only
// fills in its own title/description with JavaScript. Google often reads the first HTML only, so every
// page showed the generic site description. This script writes a copy of the built index.html for each
// page in src/data/seoRoutes.mjs (dist/bible/index.html, dist/sermons/index.html …) with that page's own
// title, description, canonical link and share (Open Graph / Twitter) tags already in place.
// Vercel serves these files first; the app then loads exactly as before.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SEO_ROUTES, SITE_URL, SITE_NAME } from '../src/data/seoRoutes.mjs'

const dist = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist')
const indexFile = join(dist, 'index.html')
if (!existsSync(indexFile)) { console.error('seo-pages: dist/index.html not found — run after vite build'); process.exit(1) }
const template = readFileSync(indexFile, 'utf8')

const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
// The build uses relative URLs (base './'), which break inside a sub-folder, so make them absolute.
const absolute = html => html.replace(/(href|src)="\.\//g, '$1="/')

function setMeta(html, attr, key, value) {
  const tag = `<meta ${attr}="${key}" content="${esc(value)}" />`
  const re = new RegExp(`<meta\\s+${attr}="${key}"[^>]*>`, 'i')
  return re.test(html) ? html.replace(re, () => tag) : html.replace('</head>', () => `  ${tag}\n</head>`)
}
function setLink(html, rel, href) {
  const tag = `<link rel="${rel}" href="${esc(href)}" />`
  const re = new RegExp(`<link\\s+rel="${rel}"[^>]*>`, 'i')
  return re.test(html) ? html.replace(re, () => tag) : html.replace('</head>', () => `  ${tag}\n</head>`)
}

let count = 0
for (const [path, { title, description }] of Object.entries(SEO_ROUTES)) {
  const fullTitle = `${title} | ${SITE_NAME}`
  const url = `${SITE_URL}${path}`
  let html = absolute(template)
  html = html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${esc(fullTitle)}</title>`)
  html = setMeta(html, 'name', 'description', description)
  html = setLink(html, 'canonical', url)
  html = setMeta(html, 'property', 'og:title', fullTitle)
  html = setMeta(html, 'property', 'og:description', description)
  html = setMeta(html, 'property', 'og:url', url)
  html = setMeta(html, 'name', 'twitter:title', fullTitle)
  html = setMeta(html, 'name', 'twitter:description', description)
  const dir = join(dist, ...path.split('/').filter(Boolean))
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.html'), html)
  count++
}
console.log(`seo-pages: wrote ${count} page files`)
