import { describe, expect, it, vi } from 'vitest'
import { healthyBusiness } from '../../../tests/fixtures/healthyBusiness'
import { buildBoard, type EngineDeps } from './engine'
import { sessionBar, withLastSession } from './lastSession'
import { memoryStore } from './store'
import { boardFlagRows } from './intradayFlags'
import { CALIB_DEF_VERSION } from '../../../shared/engine/calibration'
import { missingSession, staleReason, STALE_NO_PRICE, STALE_PAST_STOP, STALE_PAST_TARGET } from '../../../shared/engine/freshness'
import type { Candle } from '../../../shared/types'
import type { Prediction } from '../../../shared/engine/types'

const at = (iso: string) => Date.parse(iso) / 1000
const bar = (day: string, c: number): Candle => ({ t: at(`${day}T08:00:00Z`), o: c, h: c, l: c, c, v: 1000 })

// Imperial Brands, 24 December 2026, as published at 06:42
const IMB = { sym: 'IMB.L', side: 'long' as const, entry: 3428, stop: 3264.78, target: 3645.63 }
const MADE_AT = 1798094562
const asPublished = [bar('2026-12-21', 3412), bar('2026-12-22', 3428)]

describe('a price that has gone', () => {
  it('would have caught Imperial Brands', () => {
    expect(missingSession('IMB.L', asPublished, MADE_AT)).toBe('2026-12-23')
    expect(staleReason(IMB, asPublished, null, MADE_AT)).toBe(STALE_NO_PRICE)
    expect(staleReason(IMB, asPublished, { price: 3657, asOf: at('2026-12-23T16:35:00Z') }, MADE_AT)).toBe(STALE_PAST_TARGET)
    expect(staleReason(IMB, [...asPublished, bar('2026-12-23', 3657)], null, MADE_AT)).toBe(STALE_PAST_TARGET)
  })
  it('reads both sides, and passes a row whose price is current', () => {
    const fresh = [...asPublished, bar('2026-12-23', 3500)]
    expect(staleReason(IMB, fresh, { price: 3510, asOf: MADE_AT }, MADE_AT)).toBeNull()
    expect(staleReason(IMB, fresh, { price: 3200, asOf: MADE_AT }, MADE_AT)).toBe(STALE_PAST_STOP)
    const short = { sym: 'IMB.L', side: 'short' as const, entry: 3500, stop: 3650, target: 3300 }
    expect(staleReason(short, fresh, { price: 3290, asOf: MADE_AT }, MADE_AT)).toBe(STALE_PAST_TARGET)
    expect(staleReason(short, fresh, { price: 3660, asOf: MADE_AT }, MADE_AT)).toBe(STALE_PAST_STOP)
  })
  it('ignores an older quote, one in other units, and markets it does not know', () => {
    const fresh = [...asPublished, bar('2026-12-23', 3500)]
    expect(staleReason(IMB, fresh, { price: 3700, asOf: at('2026-12-22T16:35:00Z') }, MADE_AT)).toBeNull()
    expect(staleReason(IMB, fresh, { price: 35, asOf: MADE_AT }, MADE_AT)).toBeNull() // pounds against pence
    expect(missingSession('^VIX', asPublished, MADE_AT)).toBeNull()
    expect(missingSession('BTC-USD', asPublished, MADE_AT)).toBeNull()
  })
  it('does not ask for a session that never happened', () => {
    expect(missingSession('IMB.L', [bar('2026-12-24', 3835)], at('2026-12-29T06:42:00Z'))).toBeNull() // Christmas, weekend, bank holiday
    expect(missingSession('AAPL', [bar('2026-12-24', 1)], at('2026-12-29T06:42:00Z'))).toBe('2026-12-28') // New York traded
  })
})

describe('filling in the missing day', () => {
  const quarter = (time: string, o: number, h: number, l: number, c: number): Candle => ({ t: at(`2026-12-23T${time}:00Z`), o, h, l, c, v: 10 })
  const day = [quarter('08:00', 3450, 3500, 3440, 3490), quarter('08:15', 3490, 3660, 3480, 3650)]
  const quote = { price: 3657, asOf: at('2026-12-23T16:35:00Z'), todayVolume: 99 }
  it('adds the day up from its own trades and closes on the official price', () => {
    expect(sessionBar(day, '2026-12-23', quote as never)).toEqual({ t: day[0].t, o: 3450, h: 3660, l: 3440, c: 3657, v: 99 })
    expect(sessionBar(day, '2026-12-22')).toBeNull()
  })
  it('reads again only when a day is missing, and survives a failure', async () => {
    const recent = vi.fn(async () => ({ candles: day, quote: quote as never }))
    const filled = await withLastSession('IMB.L', asPublished, MADE_AT, recent)
    expect(filled.map(c => c.c)).toEqual([3412, 3428, 3657])
    await withLastSession('IMB.L', filled, MADE_AT, recent)
    expect(recent).toHaveBeenCalledTimes(1)
    expect(await withLastSession('IMB.L', asPublished, MADE_AT, async () => { throw new Error('down') })).toBe(asPublished)
  })
})

describe('the board', () => {
  const T0 = Date.parse('2025-06-02') / 1000
  const mk = (fn: (i: number) => number): Candle[] => Array.from({ length: 260 }, (_, i) => { const c = fn(i); return { t: T0 + i * 86_400, o: c, h: c * 1.015, l: c * 0.985, c, v: 1_000_000 } })
  const shorty = mk(i => (i < 200 ? 80 + i : 280 - (i - 200) * 2))
  const flat = mk(() => 500)
  const NOW = shorty[259].t + 86_400
  const deps = (over: Partial<EngineDeps>): EngineDeps => ({
    candles: async s => (s === 'NVDA' || s === 'XLK' ? shorty : ['SPY', 'QQQ', 'XLU'].includes(s) ? flat : null),
    candles5y: async () => null, capUsdM: async () => null, companyName: async () => null,
    screens: async () => [{ row: { sym: 'NVDA', price: 162, capUsdM: 50_000, changePct: null, name: null }, source: 'screener:gainers' }],
    social: async () => [], sparkCloses: async () => new Map(), insiderCoverage: async () => new Map(), smartMoney: async () => [],
    mediaTitles: async () => ['[Bloomberg] NVDA plunges as demand warns mount'], newsCatalysts: async () => [],
    dipNewsCached: async () => null, dipNews: async () => ({ verdict: 'transient', reason: 'x' }), businessHealth: async s => healthyBusiness(s, NOW),
    recentIpos: async () => [], earningsSyms: async () => new Set(), earningsCalendar: async () => [], worldReads: async () => [], holdings: async () => null, ...over,
  })
  const run = async (over: Partial<EngineDeps>, proven = true) => {
    vi.stubEnv('WILDCARD', 'off')
    const store = memoryStore()
    await store.write('config', { watchlist: [], rules: [], ytChannels: [], levMap: { NVDA: { short2x: 'INV' } } })
    if (proven) await store.write('engine-calibration', { buckets: { 'short:amber:55-70': { n: 32, hits: 22 } }, brier: [], defVersion: CALIB_DEF_VERSION, seedGeneration: 5 })
    await store.write('video-extracts', [{ url: 'yt/1', channel: 'Stocks with Josh', at: NOW - 2 * 86_400, tickers: [{ sym: 'NVDA', stance: 'bear', levels: [] }], themes: [] }])
    const { board } = await buildBoard(store, deps(over), NOW)
    vi.unstubAllEnvs()
    return { row: board.find(b => b.sym === 'NVDA') as Prediction, ledger: (await store.read<Prediction[]>(`predictions:${new Date(NOW * 1000).toISOString().slice(0, 10)}`)) ?? [] }
  }
  it('offers the row when the price is current', async () => {
    const { row, ledger } = await run({ latestQuote: async () => ({ price: 162, asOf: NOW }) })
    expect(row).toMatchObject({ side: 'short', grade: 'A' })
    expect(row.riskPct).toBeGreaterThan(0)
    expect(row.staleReason).toBeUndefined()
    expect(ledger.some(p => p.sym === 'NVDA')).toBe(true)
  })
  it('keeps a row that has run as a watch row with its reason, and out of the graded record', async () => {
    const { row, ledger } = await run({ latestQuote: async () => ({ price: 90, asOf: NOW }) })
    expect(row).toMatchObject({ side: 'short', watchOnly: true, riskPct: 0, instrument: null, paperOnly: false, staleReason: STALE_PAST_TARGET })
    expect(ledger.some(p => p.sym === 'NVDA')).toBe(false)
    expect(boardFlagRows([row], 5)).toEqual([]) // and no "back at its entry" alert on the old price
  })
  it('does the same when the last session is missing and cannot be filled in', async () => {
    const { row } = await run({ candles: async s => (s === 'NVDA' ? shorty.slice(0, -5) : ['XLK'].includes(s) ? shorty : ['SPY', 'QQQ', 'XLU'].includes(s) ? flat : null), latestQuote: async () => null })
    expect(row.staleReason).toBe(STALE_NO_PRICE)
  })
  it('says nothing about a row that was never going to be offered, and still marks it', async () => {
    const plain = await run({}, false), late = await run({ latestQuote: async () => ({ price: 90, asOf: NOW }) }, false)
    expect(plain.row.watchOnly).toBe(true) // no record behind it, so a watch row either way
    expect(late.row.staleReason).toBeUndefined()
    expect(late.ledger.map(p => p.sym)).toEqual(plain.ledger.map(p => p.sym))
    expect(late.ledger.some(p => p.sym === 'NVDA')).toBe(true)
  })
  it('changes nothing for a caller without a price source', async () => {
    const { row } = await run({})
    expect(row.riskPct).toBeGreaterThan(0)
  })
})
