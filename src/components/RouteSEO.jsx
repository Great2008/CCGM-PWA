import { useLocation } from 'react-router-dom'
import SEO from './SEO'
import { SEO_ROUTES } from '../data/seoRoutes.mjs'

// Gives a title/description to pages that don't render their own <SEO> (so the tab title and share
// preview are right when someone navigates to them inside the app). The text lives in src/data/seoRoutes.mjs.
const NO_OWN_SEO = ['/hymnal', '/programme', '/guidelines']

export default function RouteSEO() {
  const { pathname } = useLocation()
  const path = pathname.replace(/\/+$/, '') || '/'
  const r = NO_OWN_SEO.includes(path) ? SEO_ROUTES[path] : null
  return r ? <SEO title={r.title} description={r.description} path={path} /> : null
}
