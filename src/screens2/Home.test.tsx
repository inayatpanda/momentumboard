// TODAY, the first screen: the skyline and the short looks under it.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'

const DAY = 86_400, NOW = Math.floor(Date.now() / 1000)
const series: Record<string, number> = vi.hoisted(() => ({ SPY: 102, UPCO: 112, DOWNCO: 95 }))
vi.mock('../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../lib/api')>('../lib/api')
  const never = () => new Promise<never>(() => {})
  return { ...actual, getReportJson: never, getNewsDesk: never,
    getCandles: vi.fn(async (sym: string) => { if (!(sym in series)) throw new Error('no prices'); return { candles: Array.from({ length: 70 }, (_, i) => { const c = i === 69 ? series[sym] : 100; return { t: NOW - (69 - i) * DAY, o: c, h: c, l: c, c, v: 1 } }), quote: null } }) }
})
vi.mock('../lib/apiViews', async () => ({ ...(await vi.importActual<typeof import('../lib/apiViews')>('../lib/apiViews')), getBoardSlice: () => new Promise<never>(() => {}), getTrial: async () => ({ asOf: null, live: { graded: 100, beat: 38, avgExcessPct: -1.3 }, bands: [], book: { startGBP: 10_000, months: [], current: null, trades: 0, wins: 0, finishedMonths: 0, losingMonths: 0 }, spyMonths: [] }) }))

import { db } from '../lib/db'
import Home from './Home'

const show = () => render(<Router base="/app" hook={memoryLocation({ path: '/app/' }).hook}><Home /></Router>)
const follow = (...symbols: string[]) => db.watchlist.bulkPut(symbols.map(symbol => ({ symbol, addedAt: 1, riskClass: 'normal' as const })))

beforeEach(async () => { localStorage.clear(); await Promise.all([db.slices.clear(), db.candles.clear(), db.quotes.clear(), db.watchlist.clear()]) })

describe('Today', () => {
  it('counts the buildings and says each one aloud, linked to its stock', async () => {
    await follow('SPY', 'UPCO', 'DOWNCO')
    show()
    expect(await screen.findByRole('heading', { level: 1, name: '1 above water, 1 below' })).toBeInTheDocument()
    const sky = screen.getByRole('region', { name: 'Your stocks against the market' })
    expect(within(sky).getByRole('link', { name: /UPCO.*10\.0.*ahead/i })).toHaveAttribute('href', '/app/stock/UPCO')
    expect(within(sky).getByRole('link', { name: /DOWNCO.*7\.0.*behind/i })).toHaveAttribute('href', '/app/stock/DOWNCO')
  })

  it('adds a building the moment a stock joins the list', async () => {
    await follow('UPCO')
    show()
    await screen.findByRole('heading', { level: 1, name: '1 above water, 0 below' })
    await follow('DOWNCO'); window.dispatchEvent(new Event('mb-watchlist-changed'))
    expect(await screen.findByRole('heading', { level: 1, name: '1 above water, 1 below' })).toBeInTheDocument()
  })

  it('keeps the chosen time for the next visit', async () => {
    await follow('UPCO')
    show()
    fireEvent.click(screen.getByRole('button', { name: '3 months' }))
    expect(screen.getByRole('button', { name: '3 months' })).toHaveAttribute('aria-pressed', 'true')
    expect(localStorage.getItem('mb-sky-span')).toBe('3m')
  })

  it('names a stock whose prices are missing instead of drawing it', async () => {
    await follow('UPCO', 'GHOST')
    show()
    expect(await screen.findByText(/No price yet for GHOST/)).toBeInTheDocument()
  })

  it('draws the others at once when one stock has no prices, and keeps them there', async () => {
    await follow('UPCO', 'GHOST')
    show()
    await screen.findByRole('heading', { level: 1, name: '1 above water, 0 below' })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(screen.getByRole('heading', { level: 1, name: '1 above water, 0 below' })).toBeInTheDocument()
  })

  it('stops loading when there is nothing to compare', async () => {
    await follow('SPY')
    show()
    expect(await screen.findByText(/The promenade is the market fund you follow/)).toBeInTheDocument()
  })

  it('says so, and offers to try again, when the market itself has no prices', async () => {
    const spy = series.SPY; delete series.SPY
    try {
      await follow('UPCO')
      show()
      expect(await screen.findByText(/The market’s own prices could not be loaded/)).toBeInTheDocument()
      series.SPY = spy
      fireEvent.click(screen.getByRole('button', { name: 'Retry market prices' }))
      expect(await screen.findByRole('heading', { level: 1, name: '1 above water, 0 below' })).toBeInTheDocument()
    } finally { series.SPY = spy }
  })

  it('invites the first stock when the list is empty', async () => {
    show()
    await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Build your skyline' })).toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'Add a stock' })).toHaveAttribute('href', '/app/stocks?view=discover')
  })

  it('puts the true record beside the ideas', async () => {
    show()
    expect(await screen.findByText(/38 of 100 marked ideas passed their test/)).toBeInTheDocument()
  })
})
