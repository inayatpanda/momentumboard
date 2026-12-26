// The navigation: ONE component, and CSS decides the surface — five tabs along
// the bottom of a phone, a rail at the left from 1024px. The rail also lists
// the pages inside Ideas and Read (`railOnly`), hidden on the phone by CSS
// alone, so no width check can disagree with the stylesheet.

import { Link, useLocation } from 'wouter'
import { NAV_ROUTES, ROUTES } from './routes'
import { BrandMark } from '../components/BrandMark'

const ICONS: Record<string, string> = {
  // a building on the front, and its light in the water
  today: 'M5 14V8h5v6M10 14V4h5v10M15 14V9h4v5M3 14h18M6 17.5h4M13 17.5h5M8 20.5h7',
  stocks: 'M4 19V5m0 14h16M7 14l4-4 4 2 5-7',
  ideas: 'M9 18h6M10 21h4M8.5 15.5A6 6 0 1 1 15.5 15.5c-.6.6-.9 1.4-.9 2.5H9.4c0-1.1-.3-1.9-.9-2.5z',
  read: 'M4 5.5C6.5 4.5 9.5 4.7 12 6.5c2.5-1.800 5.5-2 8-1v13c-2.5-1-5.5-.8-8 1-2.5-1.800-5.5-2-8-1zM12 6.5v13',
  more: 'M4 6h16M4 12h16M4 18h16',
}

/** Pages inside a tab carry their own glyph on the rail. */
const RAIL_ICONS: Record<string, string> = {
  '/record': 'M4 19h16M7 15V9m5 6V5m5 10v-3',
  '/analytics': 'M4 18l5-6 4 3 7-9M15 6h5v5',
  '/more/paper': 'M5 3h14v18H5zM8 7h8M8 11h8M8 15h5',
  '/intel': 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 13h7',
  '/more/street': 'M3 6h18v12H3zM10 9l5 3-5 3z',
  '/more/research': 'M16 16l5 5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  '/more/calendar': 'M4 5h16v15H4zM8 3v4m8-4v4M4 10h16',
}

/** Which nav key lights up for the current path. */
export function activeKeyFor(path: string): string {
  const hit = [...ROUTES].filter(r => r.path !== '/').sort((a, b) => b.path.length - a.path.length).find(r => {
    if (r.path.includes(':')) {
      const prefix = r.path.slice(0, r.path.indexOf(':'))
      return path.startsWith(prefix)
    }
    return path === r.path || path.startsWith(r.path + '/')
  })
  return hit?.key ?? 'today'
}

export function Nav() {
  const [path] = useLocation()
  const active = activeKeyFor(path)
  // A page inside a tab lights its own rail row; its parent stays lit for the
  // phone, where the parent is the only tab it has, and CSS quiets it on the rail.
  const promoted = NAV_ROUTES.some(r => r.railOnly && path === r.path)
  return (
    <nav className={promoted ? 'v2-nav on-promoted' : 'v2-nav'} aria-label="Primary">
      <div className="nav-wordmark" aria-hidden="true"><BrandMark /> StreetSignal</div>
      {NAV_ROUTES.map(r => {
        const on = r.railOnly ? path === r.path : active === r.key
        const cls = ['v2-tab', r.railOnly ? 'rail-only' : '', on ? 'on' : ''].filter(Boolean).join(' ')
        return (
          <Link key={r.path} href={r.path} className={cls} aria-current={on ? 'page' : undefined}>
            <span className="v2-tab-icon" aria-hidden>
              <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={RAIL_ICONS[r.path] ?? ICONS[r.key]} /></svg>
            </span>
            <span className="v2-tab-label">{r.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
