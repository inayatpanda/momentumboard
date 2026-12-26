// The month ahead on Today, on a stock's page, on an idea and on Results: how
// far, never which way, and always with how far to trust it.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Router } from 'wouter'
import { memoryLocation } from 'wouter/memory-location'
import type { ShareOutlook } from '../../../shared/engine/outlook'

const row = (sym: string, over: Partial<ShareOutlook> = {}): ShareOutlook => ({ sym, asOf: '2026-12-24', price: 100, low: 88, high: 114, move: 0.1, inTen: 8, due: null, results: null, beta: 1.4, ...over })
const MARKET = { asOf: '2026-12-24', price: 7430.93, low: 7146.1, high: 7756.93, move: 0.0341 }
const NOTHING = { market: MARKET, rows: {}, none: {}, waiting: [] }
const api = vi.hoisted(() => ({ get: vi.fn(), chart: null as unknown, day0: Date.UTC(2026, 9, 1, 14, 30) / 1000 }))
vi.mock('../../lib/api', async () => ({
  ...(await vi.importActual<typeof import('../../lib/api')>('../../lib/api')),
  apiGet: api.get,
  getCandles: async () => api.chart ?? ({ candles: Array.from({ length: 85 }, (_, i) => ({ t: api.day0 + i * 86_400, o: 100, h: 100, l: 100, c: 100 + (i % 3), v: 1 })), quote: { price: 100, currency: 'USD' } }),
}))
import { db } from '../../lib/db'
import { closeDays, getOutlook, ideaMovement, limitRows, nearPrice, rescaled, sessionsAhead } from '../../lib/outlook'
import MonthAhead from './MonthAhead'
import StockMonth from './StockMonth'
import { TestedPanel } from './TestedPanel'

const show = (node: React.ReactNode) => render(<Router base="/app" hook={memoryLocation({ path: '/app/' }).hook}>{node}</Router>)
const follow = (...symbols: string[]) => db.watchlist.bulkPut(symbols.map(symbol => ({ symbol, addedAt: 1, riskClass: 'normal' as const })))
beforeEach(async () => { api.get.mockReset(); api.chart = null; await Promise.all([db.slices.clear(), db.candles.clear(), db.watchlist.clear()]) })

describe('on Today', () => {
  it('gives the market’s range by a named day, then the reader’s stocks, biggest mover first', async () => {
    await follow('SPY', 'CALM', 'WILD', 'MID', 'BTC-USD')
    api.get.mockResolvedValue({ ...NOTHING, rows: { CALM: row('CALM', { move: 0.04, low: 95, high: 106 }), WILD: row('WILD', { move: 0.2, low: 78, high: 131, due: true }), MID: row('MID') }, none: { 'BTC-USD': 'coin' } })
    show(<MonthAhead nameOf={s => s} light="amber" />)
    const part = (await screen.findByText(/likely to be between/)).closest('section')!
    expect(part).toHaveTextContent('between 7,150 and 7,760 on 27 January. It closed at 7,431 on 24 December.')
    expect(part).toHaveTextContent('The mark is the close on 24 December.')
    expect(within(part).getAllByRole('listitem').map(li => li.textContent)).toEqual(['S&P 500−4% to +4%', 'WILD results due−22% to +31%', 'MID−12% to +14%', 'CALM−5% to +6%'])
    expect(within(part).getByRole('link', { name: /WILD/ })).toHaveAttribute('href', '/app/stock/WILD')
    expect(part).toHaveTextContent('No range for BTC-USD: this was never tested on coins.')
    expect(part).toHaveTextContent('If the US market fell 5%, your 3 US stocks would fall about 7% on average.')
    expect(part).toHaveTextContent('The light is amber. On days like that, a fall of 5% or more came within a month 20 times in 100.')
    expect(part).toHaveTextContent('They say how far, never which way.')
    expect(part).toHaveTextContent('Nor can the light: a month later the market was higher 62 or 63 times in 100, whatever its colour.')
    // the market fund itself is not asked for: the S&P 500 has a row of its own
    expect(new URL(api.get.mock.calls[0][0], 'https://x').searchParams.get('symbols')!.split(',').sort()).toEqual(['BTC-USD', 'CALM', 'MID', 'WILD'])
  })
  it('shows six stocks on a phone and the rest on request', async () => {
    const width = window.innerWidth; window.innerWidth = 390
    const names = Array.from({ length: 9 }, (_, i) => `S${i}`); await follow(...names)
    api.get.mockResolvedValue({ ...NOTHING, rows: Object.fromEntries(names.map(n => [n, row(n)])) })
    show(<MonthAhead nameOf={s => s} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Show all 9 stocks' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(10)
    window.innerWidth = width
  })
  it('names the stocks that brought no prices, after trying a few times', async () => {
    await follow('SLOW', 'FINE')
    api.get.mockImplementation(async (url: string) => (url.includes('FINE') ? { ...NOTHING, rows: { FINE: row('FINE') }, waiting: ['SLOW'] } : { ...NOTHING, waiting: ['SLOW'] }))
    show(<MonthAhead nameOf={s => s} />)
    expect(await screen.findByText('No prices came through for SLOW. They are asked for again later.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /FINE/ })).toBeInTheDocument()
    expect(api.get).toHaveBeenCalledTimes(4)
  })
  it('says so when it cannot load, and offers to try again', async () => {
    await follow('AAA'); api.get.mockRejectedValue(new Error('offline'))
    show(<MonthAhead nameOf={s => s} />)
    expect(await screen.findByRole('button', { name: /Retry the month ahead/ })).toBeInTheDocument()
  })
})

describe('on a stock’s own page', () => {
  it('draws the range, says how far to trust it, and where a loss limit would be hit', async () => {
    api.get.mockResolvedValue({ ...NOTHING, rows: { AAA: row('AAA', { due: true, results: 7.2 }) } })
    show(<StockMonth sym="AAA" currency="USD" />)
    const part = await screen.findByRole('region', { name: 'The month ahead' })
    await waitFor(() => expect(part).toHaveTextContent('Likely to be between $88.00 and $114 on 27 January.'))
    expect(part).toHaveTextContent('Ranges like this have held about 8 months in 10.')
    expect(part).toHaveTextContent('Results are probably due within the month, so the range is wider. Its last eight results days moved the price 7.2% on average, up or down.')
    expect(await within(part).findByRole('slider', { name: /ends between \$88\.00 and \$114 on 27 January/ })).toBeInTheDocument()
    expect(within(part).getAllByRole('row').map(r => r.textContent)).toEqual(['A limit atThat isIs touched about', '$94.106% below1 month in 2', '$89.1011% below1 month in 4', '$83.1017% below1 month in 10'])
    fireEvent.change(within(part).getByLabelText('Try your own price'), { target: { value: '£110' } })
    expect(part).toHaveTextContent('Ordinary movement reaches that price within a month: about 35 times in 100. It is 10% above the close on 24 December.')
  })
  it('says nothing about results when the calendar and the count do not', async () => {
    api.get.mockResolvedValue({ ...NOTHING, rows: { AAA: row('AAA', { due: false }) } })
    show(<StockMonth sym="AAA" currency="USD" />)
    expect(await screen.findByText(/Likely to be between/)).toBeInTheDocument()
    expect(screen.queryByText(/[Rr]esults/)).toBeNull()
  })
  it('reads a price typed in pounds as pounds when the stock is priced in pence', async () => {
    api.get.mockResolvedValue({ ...NOTHING, rows: { 'AAA.L': row('AAA.L', { price: 12300, low: 11000, high: 13800, move: 0.09 }) } })
    api.chart = { candles: Array.from({ length: 85 }, (_, i) => ({ t: api.day0 + i * 86_400, o: 12300, h: 12300, l: 12300, c: 12300, v: 1 })), quote: { price: 12300, currency: 'GBp' } }
    show(<StockMonth sym="AAA.L" currency="GBp" />)
    await screen.findByRole('slider') // the chart is in, and on the same scale as the range
    const box = screen.getByLabelText('Try your own price, in pence'), answer = screen.getByRole('status')
    for (const typed of ['£115', '11,500', '11500p']) {
      fireEvent.change(box, { target: { value: typed } })
      expect(answer, typed).toHaveTextContent('about 40 times in 100. It is 7% below the close on 24 December.')
    }
  })
  it('waits for the currency instead of guessing dollars, and leaves it out when nothing says', async () => {
    api.get.mockResolvedValue({ ...NOTHING, rows: { 'AAA.L': row('AAA.L', { price: 432, low: 390, high: 481 }) } })
    let arrive: (chart: unknown) => void = () => {}
    api.chart = new Promise(done => { arrive = done })
    show(<StockMonth sym="AAA.L" />)
    await waitFor(() => expect(api.get).toHaveBeenCalled())
    await new Promise(r => setTimeout(r, 40))
    expect(screen.queryByText(/Likely to be between/)).toBeNull(); expect(screen.queryByRole('alert')).toBeNull()
    arrive({ candles: [], quote: { price: 432 } })
    expect(await screen.findByText(/Likely to be between/)).toHaveTextContent('Likely to be between 390 and 481 on 27 January.')
  })
  it('can be read day by day from the keyboard', async () => {
    api.get.mockResolvedValue({ ...NOTHING, rows: { AAA: row('AAA') } })
    show(<StockMonth sym="AAA" currency="USD" />)
    const chart = await screen.findByRole('slider')
    expect(chart).toHaveAttribute('aria-valuetext', '24 December: closed at $100.00')
    fireEvent.keyDown(chart, { key: 'ArrowRight' })
    expect(chart.getAttribute('aria-valuetext')).toMatch(/^28 December: likely between \$9\d\.\d0 and \$10\d$/)
    fireEvent.keyDown(chart, { key: 'End' })
    expect(chart).toHaveAttribute('aria-valuetext', '27 January: likely between $88.00 and $114')
    fireEvent.keyDown(chart, { key: 'Home' })
    expect(chart.getAttribute('aria-valuetext')).toMatch(/closed at/)
  })
  it('gives a reason instead of a range where there is none', async () => {
    api.get.mockResolvedValue({ ...NOTHING, none: { 'BTC-USD': 'coin' } })
    show(<StockMonth sym="BTC-USD" />)
    expect(await screen.findByText('Coins were never tested, so no range is given.')).toBeInTheDocument()
  })
})

describe('on an idea', () => {
  it('sets its two levels beside what ordinary movement does', () => {
    expect(ideaMovement({ side: 'long', stop: 94, target: 118 }, row('A'))).toBe('Within a month, ordinary movement alone reaches its loss limit about 50 times in 100 and its target about 10 times in 100.')
    expect(ideaMovement({ side: 'short', stop: 106, target: 85 }, row('A', { inTen: 7 }))).toMatch(/loss limit at least 60 times in 100 and its target about 15 times in 100/)
  })
  it('says nothing once the price has passed a level, or without a range', () => {
    expect(ideaMovement({ side: 'long', stop: 101, target: 118 }, row('A'))).toBeNull()
    expect(ideaMovement({ side: 'long', stop: 94, target: 99 }, row('A'))).toBeNull()
    expect(ideaMovement({ side: 'long', stop: 94, target: 118 }, null)).toBeNull()
  })
})

describe('on Results', () => {
  const tally = { since: null, n: 0, held: 0, below: 0, above: 0, weeks: 0, lost: 0, next: null }
  it('says what cannot be told, with every test, and what can', async () => {
    api.get.mockResolvedValue(tally)
    show(<TestedPanel />)
    expect(screen.getByRole('region', { name: 'What was tested' })).toHaveTextContent('Its own record. Loading…')
    expect(screen.getByText('Cannot be told.')).toBeInTheDocument()
    expect(document.querySelectorAll('.tested-list > div')).toHaveLength(12)
    expect(await screen.findByText(/Nothing has been written down yet/)).toBeInTheDocument()
  })
  it('does not claim an empty record when it could not be loaded', async () => {
    api.get.mockRejectedValue(new Error('http-500'))
    show(<TestedPanel />)
    expect(await screen.findByText(/It could not be loaded just now/)).toBeInTheDocument()
  })
  it.each([[{ since: '2026-12-24', next: '2027-01-27' }, 'every week since 24 December 2026. The first are marked on 27 January 2027.'], [{ since: '2026-12-24', n: 1204, held: 940, below: 150, above: 114, weeks: 9, lost: 3, next: '2027-04-01' }, 'Since 24 December 2026: 940 of 1,204 ranges held, which is 78 in 100. 150 ended below and 114 above. 3 could not be marked']])('keeps its own score: %#', async (over, words) => {
    api.get.mockResolvedValue({ ...tally, ...over })
    show(<TestedPanel />)
    await waitFor(() => expect(screen.getByRole('region', { name: 'What was tested' })).toHaveTextContent(words))
  })
})

describe('a long list', () => {
  it('is asked for until it is whole, a hundred names at a time', async () => {
    const names = Array.from({ length: 130 }, (_, i) => `S${i}`)
    api.get.mockImplementation(async (url: string) => {
      const asked = new URL(url, 'https://x').searchParams.get('symbols')!.split(',')
      expect(asked.length).toBeLessThanOrEqual(100)
      return { ...NOTHING, rows: Object.fromEntries(asked.slice(0, 6).map(n => [n, row(n)])), waiting: asked.slice(6) }
    })
    const all = await getOutlook(names)
    expect(Object.keys(all.rows)).toHaveLength(130); expect(all.waiting).toEqual([]); expect(all.market).toEqual(MARKET)
  })
  it('keeps what has arrived when one answer fails, and tries again', async () => {
    let n = 0
    api.get.mockImplementation(async (url: string) => {
      if (++n === 2) throw new Error('http-503')
      const asked = new URL(url, 'https://x').searchParams.get('symbols')!.split(',')
      return { ...NOTHING, rows: Object.fromEntries(asked.slice(0, 6).map(s => [s, row(s)])), waiting: asked.slice(6) }
    })
    const all = await getOutlook(Array.from({ length: 14 }, (_, i) => `S${i}`))
    expect(Object.keys(all.rows)).toHaveLength(14); expect(all.waiting).toEqual([])
    api.get.mockRejectedValue(new Error('http-503'))
    await expect(getOutlook(['A'])).rejects.toThrow('http-503')
  })
  it('asks nothing for an empty list', async () => {
    expect((await getOutlook([])).rows).toEqual({}); expect(api.get).not.toHaveBeenCalled()
  })
})

describe('the small sums', () => {
  it('names the closes the ranges came from', () => {
    expect([['2026-12-24'], ['2026-12-24', '2026-12-23', '2026-12-24'], ['2026-12-31', '2027-01-04'], ['2026-12-22', '2026-12-23', '2026-12-24']].map(d => closeDays(d.map(asOf => ({ asOf }))))).toEqual(['24 December', '23 or 24 December', '31 December or 4 January', '22 to 24 December'])
  })
  it('follows a split, and leaves a small correction alone', () => {
    const bar = (c: number) => [{ t: Date.UTC(2026, 11, 24, 14, 30) / 1000, o: c, h: c, l: c, c, v: 1 }]
    expect(rescaled(row('A'), bar(10))).toMatchObject({ price: 10, low: 8.8, high: expect.closeTo(11.4, 6), move: 0.1 })
    expect(rescaled(row('A'), bar(100.4))).toEqual(row('A')); expect(rescaled(row('A'), null)).toEqual(row('A'))
  })
  it('rounds a worked-out price to three figures', () => {
    expect([nearPrice(121.07, 'USD'), nearPrice(4366.1, 'GBp'), nearPrice(38.77, 'USD'), nearPrice(1349.8, 'USD'), nearPrice(2.345, 'GBP')]).toEqual(['$121', '4,370p', '$38.80', '$1,350', '£2.35'])
  })
  it('counts the sessions of the stock’s own exchange', () => {
    expect(sessionsAhead('2026-12-24', 'AAPL')[0]).toBe('2026-12-28')
    expect(sessionsAhead('2026-12-24', 'BP.L')[0]).toBe('2026-12-29')
    expect(sessionsAhead('2026-12-24', 'AAPL')).toHaveLength(21)
  })
  it('puts wider limits lower', () => {
    const rows = limitRows(row('A', { move: 0.3 }))
    expect(rows[0].price).toBeGreaterThan(rows[1].price); expect(rows[1].price).toBeGreaterThan(rows[2].price); expect(rows[2].price).toBeGreaterThan(0)
  })
})
