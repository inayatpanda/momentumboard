// The v2 shell (plan Task 10 + CX-3/9/11): wouter under /app, exactly the
// ratified five nav labels, deep-linkable stock pages, and an unknown-route
// catch-all that lands on Today.

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { memoryLocation } from 'wouter/memory-location'
import AppShell from './AppShell'
import { ROUTES } from './routes'

// non-static: the catch-all NAVIGATES to /app/, a static hook would pin it
const at = (path: string) => memoryLocation({ path: `/app${path}` }).hook

describe('AppShell', () => {
  it('opens Today, the skyline, at /app/', async () => {
    render(<AppShell locationHook={at('/')} />)
    expect(await screen.findByRole('region', { name: 'Your stocks against the market' })).toBeInTheDocument()
  })

  // THE PHONE BAR IS THE RATIFIED FIVE, and owner iteration 2 did not touch it:
  // the three pages promoted onto the desktop rail carry `.rail-only`, which is
  // `display: none` until 1024px. jsdom applies no stylesheet, so "what the
  // phone shows" is asserted as "the entries that are NOT rail-only" — the same
  // predicate the CSS reads, and the only form that is honest here (a
  // visibility assertion in jsdom would pass for a reason unrelated to the
  // media query).
  it('shows exactly five tabs on the phone, in order', () => {
    render(<AppShell locationHook={at('/')} />)
    const nav = screen.getByRole('navigation', { name: 'Primary' })
    const labels = [...nav.querySelectorAll('.v2-tab:not(.rail-only) .v2-tab-label')].map(el => el.textContent?.trim())
    expect(labels).toEqual(['Today', 'Stocks', 'Ideas', 'Read', 'More'])
  })

  // …and the rail lists the pages that live inside Ideas and Read as well,
  // because it has the height for them. Nothing is listed twice.
  it('carries the pages inside Ideas and Read on the wide-screen rail', () => {
    render(<AppShell locationHook={at('/')} />)
    const nav = screen.getByRole('navigation', { name: 'Primary' })
    const labels = [...nav.querySelectorAll('.v2-tab-label')].map(el => el.textContent?.trim())
    expect(labels).toEqual(['Today', 'Stocks', 'Ideas', 'Results', 'Analytics', 'Read', 'Daily report', 'News', 'YouTube & social', 'Research', 'Calendar', 'More'])
  })

  it('the promoted entries link to their real routes', () => {
    render(<AppShell locationHook={at('/')} />)
    const nav = screen.getByRole('navigation', { name: 'Primary' })
    const hrefs = [...nav.querySelectorAll('.v2-tab.rail-only')].map(a => a.getAttribute('href'))
    expect(hrefs).toEqual(['/app/record', '/app/analytics', '/app/more/paper', '/app/intel', '/app/more/street', '/app/more/research', '/app/more/calendar'])
  })

  it('lights YouTube & social’s own rail row inside the page, with a glyph of its own', () => {
    render(<AppShell locationHook={at('/more/street')} />)
    const nav = screen.getByRole('navigation', { name: 'Primary' })
    expect(nav).toHaveClass('on-promoted')
    const street = [...nav.querySelectorAll('.v2-tab')].find(a => a.textContent?.includes('YouTube & social'))!
    expect(street).toHaveClass('on')
    expect(street).toHaveAttribute('aria-current', 'page')
    // every rail glyph is distinct — a shared one makes two rows look like one
    const glyphs = [...nav.querySelectorAll('.v2-tab-icon')].map(el => el.querySelector('path')?.getAttribute('d'))
    expect(glyphs.every(Boolean)).toBe(true)
    expect(new Set(glyphs).size).toBe(glyphs.length)
  })

  it('a promoted page lights its own row, and marks the nav so the rail can quiet its parent', () => {
    render(<AppShell locationHook={at('/more/research')} />)
    const nav = screen.getByRole('navigation', { name: 'Primary' })
    expect(nav).toHaveClass('on-promoted')
    const research = [...nav.querySelectorAll('.v2-tab')].find(a => a.textContent?.includes('Research'))!
    expect(research).toHaveClass('on')
    expect(research).toHaveAttribute('aria-current', 'page')
    // on the phone the parent tab is the only one it has, so it stays lit
    const parent = [...nav.querySelectorAll('.v2-tab:not(.rail-only)')].find(a => a.textContent?.includes('Read'))!
    expect(parent).toHaveClass('on')
  })

  it('How predictions work lights Ideas, with no rail row of its own', async () => {
    render(<AppShell locationHook={at('/more/gates')} />)
    const nav = screen.getByRole('navigation', { name: 'Primary' })
    expect(nav).not.toHaveClass('on-promoted')
    expect([...nav.querySelectorAll('.v2-tab-label')].some(el => el.textContent?.includes('Gates'))).toBe(false)
    const ideas = [...nav.querySelectorAll('.v2-tab')].find(a => a.textContent?.includes('Ideas'))!
    expect(ideas).toHaveClass('on')
  })

  it('deep-links a stock page with its symbol', async () => {
    render(<AppShell locationHook={at('/stock/NVDA')} />)
    // 5s: the lazy StockPage chunk resolves in ~300ms alone but can exceed
    // RTL's 1s default under full-suite parallel load (verified flake)
    expect(await screen.findByRole('heading', { level: 1, name: /\bNVDA\b/ }, { timeout: 5000 })).toBeInTheDocument()
  })

  it('routes /board even though it has no tab', async () => {
    render(<AppShell locationHook={at('/board')} />)
    expect(await screen.findByRole('heading', { name: /everything the app looked at/i })).toBeInTheDocument()
  })

  it('routes Analytics as a normal page rather than a drawer', async () => {
    render(<AppShell locationHook={at('/analytics')} />)
    expect(await screen.findByRole('heading', { name: /^analytics$/i })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: /analytics/i })).toBeNull()
  })

  it('sends unknown routes home to Today', async () => {
    render(<AppShell locationHook={at('/no-such-page')} />)
    expect(await screen.findByRole('region', { name: 'Your stocks against the market' })).toBeInTheDocument()
  })

  // No feature may be lost: every address that was ever a page still is one.
  it('keeps every address the app has ever had', () => {
    const paths = ROUTES.map(r => r.path)
    for (const p of ['/', '/stocks', '/stocks/movers', '/stocks/sectors', '/stock/:sym', '/today', '/board', '/intel', '/record', '/analytics', '/more', '/more/gates', '/more/street', '/more/research', '/more/calendar', '/more/paper', '/settings']) expect(paths, p).toContain(p)
  })
})
