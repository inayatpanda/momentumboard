import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStore } from './store'
import { OUTLOOK_VERSION, monthEnd } from '../../../shared/engine/outlook'
import { isTradingDay } from '../../../shared/marketSessions'
import type { Candle } from '../../../shared/types'

const cache = vi.hoisted(() => ({ warm: new Map<string, unknown>(), cold: new Map<string, unknown>(), asked: [] as string[] }))
vi.mock('./marketCache', () => ({
  warmMarketCache: async (symbols: string[]) => ({ quotes: new Map(), candles: new Map(symbols.filter(s => cache.warm.has(s)).map(s => [s, cache.warm.get(s)])) }),
  cachedCandles: async (sym: string) => { cache.asked.push(sym); return cache.cold.get(sym) ?? null },
}))
import { finished, OUTLOOK_KEY, OUTLOOK_LOG_KEY, readOutlook, readTally, refreshOutlook, storeOutlook, type OutlookDeps, type OutlookLog } from './outlook'

const DAY = 86_400, at = (iso: string) => Date.parse(iso) / 1000
/** real sessions up to and including `last`, zigzagging by `step` */
const tape = (last: string, step: number, n = 260, exchange: 'US' | 'LSE' = 'US'): Candle[] => {
  const days: string[] = []
  for (let t = at(`${last}T14:30:00Z`); days.length < n; t -= DAY) { const d = new Date(t * 1000).toISOString().slice(0, 10); if (isTradingDay(exchange, d)) days.unshift(d) }
  return days.map((d, i) => { const c = i % 2 ? 100 * (1 + step) : 100; return { t: at(`${d}T14:30:00Z`), o: c, h: c, l: c, c, v: 1 } })
}
const vix = (last: string) => tape(last, 0, 260).map(c => ({ ...c, c: 15 }))
const MONDAY = at('2026-12-28T06:00:00Z'), LAST = '2026-12-24'
const market = (last = LAST) => ({ SPY: tape(last, 0.008), '^VIX': vix(last), '^GSPC': tape(last, 0.008) })
const deps = (tapes: Record<string, Candle[]>, over: Partial<OutlookDeps> = {}): OutlookDeps =>
  ({ candles: vi.fn(async (s: string) => tapes[s] ?? null), history: vi.fn(async () => null), resultsDays: vi.fn(async () => []), ...over })

beforeEach(() => { cache.warm.clear(); cache.cold.clear(); cache.asked.length = 0 })
afterEach(() => vi.unstubAllGlobals())

describe('the daily job', () => {
  it('stores one record: the market and every share, coins left out', async () => {
    const store = memoryStore(), d = deps({ ...market(), AAA: tape(LAST, 0.02), 'BBB.L': tape(LAST, 0.02, 260, 'LSE'), 'BTC-USD': tape(LAST, 0.04) })
    const out = await storeOutlook(store, d, MONDAY, ['aaa', 'AAA', 'BBB.L', 'BTC-USD', 'GONE'])
    expect(Object.keys(out!.rows).sort()).toEqual(['AAA', 'BBB.L'])
    expect(out!.market!.low).toBeLessThan(out!.market!.price)
    expect(await store.read(OUTLOOK_KEY)).toEqual(out)
    expect(d.resultsDays).toHaveBeenCalledTimes(1) // a London share files nothing in the US
  })
  it('leaves the last record standing when the market has no prices', async () => {
    const store = memoryStore(); await store.write(OUTLOOK_KEY, { old: true })
    expect(await storeOutlook(store, deps({ AAA: tape(LAST, 0.02) }), MONDAY, ['AAA'])).toBeNull()
    expect(await store.read(OUTLOOK_KEY)).toEqual({ old: true })
  })
  it('widens the range when results are due, and keeps the last known dates when the filings site fails', async () => {
    const store = memoryStore(), bars = tape(LAST, 0.02), tapes = { ...market(), AAA: bars }
    const day = (back: number) => new Date(bars[bars.length - 1 - back].t * 1000).toISOString().slice(0, 10)
    const near = await storeOutlook(store, deps(tapes, { resultsDays: async () => [{ date: day(10), late: false }] }), MONDAY, ['AAA'])
    const due = await storeOutlook(memoryStore(), deps(tapes, { resultsDays: async () => [{ date: day(50), late: false }] }), MONDAY, ['AAA'])
    expect([near!.rows.AAA.due, due!.rows.AAA.due]).toEqual([false, true])
    expect(due!.rows.AAA.high - due!.rows.AAA.low).toBeGreaterThan(near!.rows.AAA.high - near!.rows.AAA.low)
    const failed = await storeOutlook(store, deps(tapes, { resultsDays: async () => { throw new Error('403') } }), MONDAY + 8 * DAY, ['AAA'])
    expect(failed!.rows.AAA.due).toBe(false)
  })
  it('asks the filings site once a week, and daily only while results are due', async () => {
    const bars = tape(LAST, 0.02), day = (back: number) => new Date(bars[bars.length - 1 - back].t * 1000).toISOString().slice(0, 10)
    for (const [back, calls] of [[10, 1], [50, 2]]) {
      const store = memoryStore(), resultsDays = vi.fn(async () => [{ date: day(back), late: false }]), d = deps({ ...market(), AAA: bars }, { resultsDays })
      await storeOutlook(store, d, MONDAY, ['AAA']); await storeOutlook(store, d, MONDAY + DAY, ['AAA'])
      expect(resultsDays).toHaveBeenCalledTimes(calls)
    }
  })
  it('takes results from the calendar when it has them: later than the last close, or that day after the bell', async () => {
    const early = [{ date: '2026-12-10', late: false }] // an early notice, from which counting alone would say "not due"
    for (const [date, time, due] of [['2027-01-05', 'unknown', true], [LAST, 'post', true], [LAST, 'pre', false], ['2026-12-22', 'post', false], ['2027-02-20', 'post', false]] as const) {
      const store = memoryStore()
      await store.write('earnings-calendar:v1', { rows: { x: { sym: 'AAA', date, time, epsActual: null, epsForecast: null, surprisePct: null } } })
      const out = await storeOutlook(store, deps({ ...market(), AAA: tape(LAST, 0.02) }, { resultsDays: async () => early }), MONDAY, ['AAA'])
      expect(out!.rows.AAA.due, `${date} ${time}`).toBe(due)
    }
  })
  it('keeps a stock’s last range, with its own date, when its prices do not come through', async () => {
    const store = memoryStore()
    await storeOutlook(store, deps({ ...market('2026-12-23'), AAA: tape('2026-12-23', 0.02), BBB: tape('2026-12-23', 0.02) }), MONDAY - 4 * DAY, ['AAA', 'BBB'])
    const next = await storeOutlook(store, deps({ ...market(), AAA: tape(LAST, 0.02) }), MONDAY, ['AAA', 'BBB'])
    expect([next!.rows.AAA.asOf, next!.rows.BBB.asOf]).toEqual([LAST, '2026-12-23'])
    const later = await storeOutlook(store, deps({ ...market(), AAA: tape(LAST, 0.02) }), MONDAY + 7 * DAY, ['AAA', 'BBB'])
    expect(later!.rows.BBB).toBeUndefined()
  })
  it('lets a stock go once its prices have been gone for six days, however often the job runs', async () => {
    const store = memoryStore(), full = tape('2027-01-29', 0.02, 320), gone = tape('2026-12-10', 0.02), seen: string[] = []
    // every morning for eight days, then now and then until the first week is a week overdue
    const mornings = [...Array.from({ length: 8 }, (_, i) => `2026-12-${11 + i}`), '2027-01-20', '2027-01-29'].map(d => at(`${d}T06:00:00Z`)), whole = market('2027-01-29')
    for (const t of mornings) {
      const last = new Date((t - DAY) * 1000).toISOString().slice(0, 10), upTo = (c: Candle[]) => c.filter(b => new Date(b.t * 1000).toISOString().slice(0, 10) <= last)
      const tapes = { ...Object.fromEntries(Object.entries(whole).map(([s, c]) => [s, upTo(c)])), AAA: upTo(full), ...(t < at('2026-12-12T00:00:00Z') ? { GONE: gone } : {}) }
      const out = await storeOutlook(store, deps(tapes), t, ['AAA', 'GONE'])
      if (out!.rows.GONE) seen.push(last)
    }
    expect(seen).toEqual(['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'])
    // so it is in one week's list, not in every one after it
    const { batches } = (await store.read<OutlookLog>(OUTLOOK_LOG_KEY))!
    expect(batches[0].marked).toMatchObject({ n: 2, lost: 1 })
    expect(batches.slice(1).every(b => b.rows.every(r => r[0] !== 'GONE'))).toBe(true)
  })
  it('follows the reader’s list, today’s ideas and the shares the engine watches', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('no network in a test') }))
    const store = memoryStore(), tapes: Record<string, Candle[]> = { ...market(), AAA: tape(LAST, 0.02), BBB: tape(LAST, 0.02), 'CCC.L': tape(LAST, 0.02, 260, 'LSE') }
    await Promise.all([store.write('config', { watchlist: [{ symbol: 'aaa' }] }), store.write('engine-board', { board: [{ sym: 'BBB' }] }), store.write('engine-roster', [{ sym: 'CCC.L' }])])
    expect(await refreshOutlook(store, async s => tapes[s] ?? null, MONDAY)).toMatch(/^3 shares, S&P 500 [\d.]+ to [\d.]+ from the close on 2026-12-24$/)
    expect(await refreshOutlook(memoryStore(), async () => null, MONDAY)).toBe('no market prices, the last record stands')
  })
  it('never uses a day that has not finished, nor one that finished minutes ago', () => {
    const bars = tape('2026-12-28', 0.02)
    expect(finished('AAA', bars, at('2026-12-28T16:00:00Z')).length).toBe(bars.length - 1)
    expect(finished('AAA', bars, at('2026-12-28T21:10:00Z')).length).toBe(bars.length - 1)
    expect(finished('AAA', bars, at('2026-12-28T21:30:00Z')).length).toBe(bars.length)
    expect(finished('AAA', null, MONDAY)).toEqual([])
  })
})

describe('keeping score of itself', () => {
  it('writes the ranges down once a week and marks them when the month is over', async () => {
    const store = memoryStore(), run = (now: number, last: string) => storeOutlook(store, deps({ ...market(last), AAA: tape(last, 0.02) }), now, ['AAA'])
    await run(MONDAY, LAST)
    await run(MONDAY + DAY, '2026-12-28')
    expect((await store.read<OutlookLog>(OUTLOOK_LOG_KEY))!.batches.map(b => [b.date, b.rows.length])).toEqual([[LAST, 2]])
    expect(await readTally(store)).toEqual({ since: LAST, n: 0, held: 0, below: 0, above: 0, weeks: 0, lost: 0, next: monthEnd(LAST) })
    const end = monthEnd(LAST)
    await run(at(`${end}T23:00:00Z`), end)
    const log = await store.read<OutlookLog>(OUTLOOK_LOG_KEY)
    expect(log!.batches[0]).toEqual({ date: LAST, rows: [], marked: { n: 2, held: 2, below: 0, above: 0, lost: 0 } })
    expect(await readTally(store)).toMatchObject({ since: LAST, n: 2, held: 2, weeks: 1, next: monthEnd(end) })
  })
  it('waits a week for a missing stock, then says it could not be marked', async () => {
    const store = memoryStore(), names = ['AAA', 'BBB', 'CCC'], end = monthEnd(LAST), first = Object.fromEntries(names.map(s => [s, tape(LAST, 0.02)]))
    await storeOutlook(store, deps({ ...market(), ...first }), MONDAY, names)
    const run = async (day: string) => {
      await storeOutlook(store, deps({ ...market(day), AAA: tape(day, 0.02), BBB: tape(day, 0.02) }), at(`${day}T23:00:00Z`), names)
      return (await store.read<OutlookLog>(OUTLOOK_LOG_KEY))!.batches[0].marked
    }
    expect(await run(end)).toBeUndefined()
    expect(await run('2027-02-02')).toBeUndefined()
    expect(await run('2027-02-03')).toEqual({ n: 3, held: 3, below: 0, above: 0, lost: 1 })
    expect((await readTally(store)).lost).toBe(1)
  })
  it('starts again when the sums change', async () => {
    const store = memoryStore()
    await store.write(OUTLOOK_LOG_KEY, { version: 'older', batches: [{ date: '2026-01-02', rows: [], marked: { n: 9, held: 1, below: 8, above: 0 } }] })
    expect((await readTally(store)).n).toBe(0)
    await storeOutlook(store, deps({ ...market(), AAA: tape(LAST, 0.02) }), MONDAY, ['AAA'])
    expect((await store.read<OutlookLog>(OUTLOOK_LOG_KEY))!.batches).toHaveLength(1)
  })
})

describe('for a reader', () => {
  it('serves the stored record without fetching anything', async () => {
    const store = memoryStore(), out = await storeOutlook(store, deps({ ...market(), AAA: tape(LAST, 0.02) }), MONDAY, ['AAA'])
    expect(await readOutlook(store, ['AAA', 'BTC-USD'], MONDAY)).toEqual({ market: out!.market, rows: out!.rows, none: { 'BTC-USD': 'coin' }, waiting: [] })
    expect(cache.asked).toEqual([])
  })
  it('works a missing share out by the same sums', async () => {
    const store = memoryStore(), bars = tape(LAST, 0.02), all = { ...market(), AAA: bars }
    const out = await storeOutlook(store, deps(all), MONDAY, ['AAA'])
    for (const [s, c] of Object.entries(all)) cache.warm.set(s, c)
    const view = await readOutlook(memoryStore(), ['AAA'], MONDAY)
    expect(view.rows.AAA).toEqual(out!.rows.AAA); expect(view.market).toEqual(out!.market)
  })
  it('works out six at a time, whether their prices are stored or not, and lists the rest with untried ones first', async () => {
    const symbols = Array.from({ length: 12 }, (_, i) => `S${i}`)
    for (const [s, c] of Object.entries(market())) cache.cold.set(s, c)
    for (const s of symbols.slice(1)) cache.cold.set(s, tape(LAST, 0.02))
    const view = await readOutlook(memoryStore(), symbols, MONDAY)
    expect(cache.asked.sort()).toEqual(['S0', 'S1', 'S2', 'S3', 'S4', 'S5', 'SPY', '^GSPC', '^VIX'])
    expect(Object.keys(view.rows)).toEqual(['S1', 'S2', 'S3', 'S4', 'S5'])
    expect(view.waiting).toEqual(['S6', 'S7', 'S8', 'S9', 'S10', 'S11', 'S0'])
    for (const [s, c] of cache.cold) cache.warm.set(s, c)
    expect(Object.keys((await readOutlook(memoryStore(), symbols, MONDAY)).rows)).toHaveLength(5)
  })
  it('says why there is no range', async () => {
    for (const [s, c] of Object.entries(market())) cache.warm.set(s, c)
    cache.warm.set('NEW', tape(LAST, 0.02, 90)); cache.warm.set('OLD', tape('2026-11-02', 0.02))
    expect((await readOutlook(memoryStore(), ['NEW', 'OLD'], MONDAY)).none).toEqual({ NEW: 'young', OLD: 'quiet' })
  })
  it('still serves Thursday’s record on the Tuesday after a long weekend', async () => {
    const store = memoryStore(), out = await storeOutlook(store, deps({ ...market(), AAA: tape(LAST, 0.02) }), MONDAY, ['AAA'])
    expect((await readOutlook(store, ['AAA'], MONDAY + 5 * DAY)).rows).toEqual(out!.rows); expect(cache.asked).toEqual([])
  })
  it('does not serve a record a week out of date, or one made by other sums', async () => {
    for (const [s, c] of Object.entries(market())) cache.warm.set(s, c)
    cache.warm.set('AAA', tape(LAST, 0.02))
    for (const over of [{ version: OUTLOOK_VERSION, generatedAt: MONDAY - 6 * DAY }, { version: 'older', generatedAt: MONDAY }]) {
      const store = memoryStore(); await store.write(OUTLOOK_KEY, { market: null, rows: { AAA: { sym: 'AAA', price: 1 } }, ...over })
      expect((await readOutlook(store, ['AAA'], MONDAY)).rows.AAA.price).toBeGreaterThan(90)
    }
  })
})
