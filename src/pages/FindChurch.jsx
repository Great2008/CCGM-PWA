import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import supabase from '../lib/supabase'
import { useHomepageContent } from '../hooks/useContent'
import SEO from '../components/SEO'

export default function FindChurch() {
  const { data: homepage } = useHomepageContent()
  const [branches, setBranches] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')

  useEffect(() => {
    let active = true
    supabase.from('church_branches')
      .select('id,name,location,country')
      .eq('active', true)
      .order('name')
      .then(({ data, error: queryError }) => {
        if (!active) return
        if (queryError) setError('We could not load church branches right now. Please try again later.')
        setBranches(data || [])
        setLoading(false)
      })
    return () => { active = false }
  }, [])

  const visibleBranches = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return branches
    return branches.filter(branch =>
      [branch.name, branch.location, branch.country].filter(Boolean).join(' ').toLowerCase().includes(q)
    )
  }, [branches, search])

  const serviceTimes = (homepage.serviceTimes || []).filter(item => item.name || item.time)

  return (
    <>
      <SEO
        title="Find a Church"
        description="Find a CCG World church branch near you. Locate Christian Church Of God Mission branches worldwide."
        path="/find-church"
      />
      <div style={{ minHeight: '100vh', background: 'var(--cream)', paddingTop: 66 }}>
        <div style={{
          background: 'linear-gradient(135deg, var(--brand-deep) 0%, var(--brand-mid) 100%)',
          padding: 'clamp(40px,8vw,80px) 5% 44px',
          position: 'relative', overflow: 'hidden',
        }}>
          <div style={{ position: 'absolute', inset: 0, backgroundImage: 'radial-gradient(circle at 70% 50%, rgba(37,99,235,0.2) 0%, transparent 60%)', pointerEvents: 'none' }} />
          <div style={{ maxWidth: 1160, margin: '0 auto', position: 'relative' }}>
            <span className="section-label">Worship With Us</span>
            <h1 style={{ fontFamily: 'var(--font-display)', fontWeight: 900, fontSize: 'clamp(1.8rem,4vw,2.8rem)', color: 'white', margin: '6px 0 12px', lineHeight: 1.2 }}>
              ⛪ Find a CCGM Branch
            </h1>
            <p style={{ color: 'rgba(255,255,255,0.7)', maxWidth: 520, fontSize: '0.95rem', lineHeight: 1.7 }}>
              Find a church branch and join us for worship. Branch information is maintained by the CCG World team.
            </p>
            <div style={{ display: 'flex', gap: 12, marginTop: 20, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(255,255,255,0.1)', padding: '8px 16px', borderRadius: 30, fontSize: '0.8rem', color: 'rgba(255,255,255,0.85)', fontWeight: 600 }}>
                ⛪ {branches.length} active {branches.length === 1 ? 'branch' : 'branches'}
              </div>
            </div>
          </div>
        </div>

        <div style={{ maxWidth: 1160, margin: '0 auto', padding: '32px 5% 60px' }}>
          <div className="finder-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 24, alignItems: 'start' }}>
            <section style={{ borderRadius: 18, padding: 22, boxShadow: 'var(--shadow-md)', border: '1.5px solid var(--border, #e2e8f0)', background: 'var(--white, white)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 18 }}>
                <div>
                  <h2 style={{ margin: 0, color: 'var(--text-dark)', fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>Church branches</h2>
                  <p style={{ margin: '5px 0 0', color: 'var(--text-mid)', fontSize: '.85rem' }}>Search by branch name, city or country.</p>
                </div>
                <input
                  type="search"
                  value={search}
                  onChange={event => setSearch(event.target.value)}
                  placeholder="Search branches…"
                  aria-label="Search church branches"
                  style={{ minWidth: 220, maxWidth: '100%', padding: '11px 14px', borderRadius: 10, border: '1px solid var(--border, #d1d5db)', background: 'var(--white, white)', color: 'var(--text-dark)' }}
                />
              </div>

              {loading ? (
                <div style={{ padding: 42, textAlign: 'center', color: 'var(--text-mid)' }}>Loading church branches…</div>
              ) : error ? (
                <div role="alert" style={{ padding: 24, color: 'var(--text-mid)' }}>{error}</div>
              ) : visibleBranches.length === 0 ? (
                <div style={{ padding: 42, textAlign: 'center', color: 'var(--text-mid)' }}>
                  <div style={{ fontSize: '2rem', marginBottom: 10 }}>⛪</div>
                  {branches.length ? 'No branches match your search.' : 'Branch locations will appear here once they have been added by the church team.'}
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))', gap: 14 }}>
                  {visibleBranches.map(branch => {
                    const place = [branch.name, branch.location, branch.country].filter(Boolean).join(', ')
                    const directions = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(place)
                    return (
                      <article key={branch.id} style={{ border: '1px solid var(--border, #e2e8f0)', borderRadius: 14, padding: 18, background: 'var(--cream, #f8faf8)' }}>
                        <div style={{ fontSize: '1.35rem', marginBottom: 8 }}>📍</div>
                        <h3 style={{ margin: '0 0 5px', color: 'var(--text-dark)', fontSize: '1rem' }}>{branch.name}</h3>
                        {(branch.location || branch.country) && <p style={{ margin: '0 0 14px', color: 'var(--text-mid)', fontSize: '.84rem' }}>{[branch.location, branch.country].filter(Boolean).join(', ')}</p>}
                        <a href={directions} target="_blank" rel="noreferrer" style={{ color: 'var(--brand-mid)', fontWeight: 700, fontSize: '.82rem' }}>Get directions ↗</a>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>

            <aside style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ background: 'linear-gradient(135deg, var(--brand-deep), var(--brand-mid))', borderRadius: 14, padding: '18px 20px', color: 'white' }}>
                <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 800, fontSize: '.95rem', margin: '0 0 14px' }}>🕐 Service Times</h2>
                {serviceTimes.length ? serviceTimes.map((service, index) => (
                  <div key={service.day || index} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '9px 0', borderBottom: index < serviceTimes.length - 1 ? '1px solid rgba(255,255,255,0.12)' : 'none' }}>
                    <span style={{ fontSize: '.82rem', color: 'rgba(255,255,255,0.85)' }}>{service.icon || '⛪'} {service.name || service.day}</span>
                    <span style={{ fontSize: '.82rem', fontWeight: 700, color: 'var(--gold)', textAlign: 'right' }}>{service.time || service.day}</span>
                  </div>
                )) : <p style={{ margin: 0, fontSize: '.84rem', color: 'rgba(255,255,255,.8)' }}>Please contact the church for current service times.</p>}
              </div>

              <div style={{ background: 'var(--brand-pale)', borderRadius: 14, padding: '18px 20px', border: '1px solid var(--border, #d1e7d6)' }}>
                <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 800, color: 'var(--text-dark)', fontSize: '.95rem', margin: '0 0 8px' }}>🤝 New Here?</h2>
                <p style={{ fontSize: '.82rem', color: 'var(--text-mid)', lineHeight: 1.6, margin: '0 0 14px' }}>We would love to welcome you. Contact us before your first visit.</p>
                <Link to="/contact" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '10px 18px', borderRadius: 30, background: 'var(--brand-mid)', color: 'white', fontWeight: 700, fontSize: '.82rem', textDecoration: 'none' }}>Contact Us</Link>
              </div>
            </aside>
          </div>
        </div>
        <style>{`
          @media(max-width:860px) { .finder-grid { grid-template-columns: 1fr !important; } }
        `}</style>
      </div>
    </>
  )
}
