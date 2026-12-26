import { describe, expect, it } from 'vitest'
import type { Candle } from '../types'
import golden from './outlook.golden.json'
import { LIGHT_ODDS, listFall, markBatch, marketBeta, marketOutlook, monthEnd, resultsDue, shareMove, shareOutlook, touchChance, touchWords, usualResultsMove, type OutlookBatch, type ShareOutlook } from './outlook'

const START = Date.UTC(2025, 0, 1, 14, 30) / 1000
/** daily bars, one per calendar day, so a session count is a day count */
const bars = (closes: number[]): Candle[] => closes.map((c, i) => ({ t: START + i * 86_400, o: c, h: c, l: c, c, v: 1 }))
const iso = (i: number) => new Date((START + i * 86_400) * 1000).toISOString().slice(0, 10)
/** a share that moves `step` up then down each day */
const zigzag = (n: number, step: number, from = 100) => Array.from({ length: n }, (_, i) => (i % 2 ? from * (1 + step) : from))
const row = (over: Partial<ShareOutlook> = {}): ShareOutlook => ({ sym: 'X', asOf: iso(0), price: 100, low: 88, high: 114, move: 0.1, inTen: 8, due: null, results: null, beta: 1, ...over })

describe('how far a share may move', () => {
  it('gives the same answer as the study that tested it', () => {
    // within half a percent: the saved answers are rounded to four places
    for (const g of golden.gold) expect(shareMove(g.closes, g.vix, golden.spy, g.flag == null ? null : g.flag === 1)! / g.move, g.sym).toBeCloseTo(1, 2)
    expect(marketOutlook(bars(golden.index.closes), golden.index.vix)?.move).toBeCloseTo(golden.index.move, 3)
  })
  it('expects more from a share that moves more, when fear is higher, and when results are due', () => {
    const calm = zigzag(260, 0.01), wild = zigzag(260, 0.03), spy = zigzag(30, 0.008)
    expect(shareMove(wild, 15, spy, null)!).toBeGreaterThan(shareMove(calm, 15, spy, null)! * 2)
    expect(shareMove(calm, 40, spy, null)!).toBeGreaterThan(shareMove(calm, 15, spy, null)!)
    expect(shareMove(calm, 15, spy, true)! / shareMove(calm, 15, spy, false)!).toBeCloseTo(1.19, 1)
  })
  it('says nothing about a young share, a coin, a dead tape or a broken price', () => {
    const spy = bars(zigzag(260, 0.008)), ok = bars(zigzag(260, 0.02))
    expect(shareOutlook('NEW', { candles: bars(zigzag(200, 0.02)).map(c => ({ ...c, t: c.t + 60 * 86_400 })), vix: 15, spy })).toBeNull()
    expect(shareOutlook('BTC-USD', { candles: ok, vix: 15, spy })).toBeNull()
    expect(shareOutlook('GONE', { candles: ok.map(c => ({ ...c, t: c.t - 30 * 86_400 })), vix: 15, spy })).toBeNull()
    expect(shareOutlook('BAD', { candles: ok.map((c, i) => (i === 40 ? { ...c, c: 0 } : c)), vix: 15, spy })).toBeNull()
    expect(shareOutlook('NOVIX', { candles: ok, vix: NaN, spy })).toBeNull()
  })
  it('puts the price inside its range and says 7 in 10 for a jumpy share', () => {
    const spy = bars(zigzag(260, 0.008)), o = shareOutlook('X', { candles: bars(zigzag(260, 0.02)), vix: 15, spy })!, jumpy = shareOutlook('X', { candles: bars(zigzag(260, 0.05)), vix: 15, spy })!
    expect(o.low).toBeLessThan(o.price); expect(o.high).toBeGreaterThan(o.price)
    expect([o.inTen, jumpy.inTen]).toEqual([8, 7])
    expect(o.asOf).toBe(iso(259))
  })
  it('gives the S&P 500 fund the range of the S&P 500, not a wider one', () => {
    const spy = bars(zigzag(260, 0.008)), o = shareOutlook('SPY', { candles: spy, vix: 15, spy })!, m = marketOutlook(spy, 15)!
    expect([o.low, o.high, o.move]).toEqual([expect.closeTo(m.low, 1), expect.closeTo(m.high, 1), m.move])
    expect(shareOutlook('QQQ', { candles: spy, vix: 15, spy })!.move).toBeGreaterThan(m.move)
  })
  it('gives a beta to US shares only', () => {
    const spy = bars(zigzag(260, 0.01)), twice = bars(zigzag(260, 0.02))
    expect(marketBeta(twice, spy)).toBeCloseTo(2, 1)
    expect(shareOutlook('X', { candles: twice, vix: 15, spy })?.beta).toBeCloseTo(2, 1)
    expect(shareOutlook('X.L', { candles: twice, vix: 15, spy })?.beta).toBeNull()
  })
  it('measures beta only on days both traded', () => {
    // the share misses every tenth day; matched to the wrong day its moves would run against the market's
    const spy = bars(zigzag(300, 0.01)), gaps = bars(zigzag(300, 0.02)).filter((_, i) => i % 10 !== 3)
    const both = gaps.map(c => ({ own: c.c, market: spy.find(s => s.t === c.t)!.c })).slice(-253), steps = both.slice(1).map((b, i) => [Math.log(b.market / both[i].market), Math.log(b.own / both[i].own)])
    const mean = steps.reduce((a, [x]) => a + x, 0) / steps.length, slope = steps.reduce((a, [x, y]) => a + (x - mean) * y, 0) / steps.reduce((a, [x]) => a + (x - mean) ** 2, 0)
    expect(marketBeta(gaps, spy)).toBeCloseTo(slope, 2)
    expect(marketBeta(gaps.slice(-200), spy)).toBeNull()
  })
})

describe('results days', () => {
  const candles = bars(Array.from({ length: 130 }, () => 100))
  it('are due once the last were 42 sessions ago, and unknown when too old or absent', () => {
    const at = (i: number, late = false) => resultsDue(candles, [{ date: iso(i), late }])
    expect([at(129 - 41), at(129 - 42), at(129 - 75), at(129 - 76)]).toEqual([false, true, true, null])
    expect(at(129 - 42, true)).toBe(false) // filed after the bell: the next session is the first to know
    expect(resultsDue(candles, [])).toBeNull(); expect(resultsDue(candles, null)).toBeNull()
  })
  it('ignores results filed since the last close, which no price can know yet', () => {
    expect(resultsDue(candles, [{ date: iso(129 - 60), late: false }, { date: iso(129), late: true }])).toBe(true)
  })
  it('take the calendar’s word that results are coming, over a count from an early notice', () => {
    const spy = bars(zigzag(260, 0.008)), share = bars(zigzag(260, 0.02)), notice = [{ date: iso(250), late: false }]
    const counted = shareOutlook('X', { candles: share, vix: 15, spy, results: notice })!, told = shareOutlook('X', { candles: share, vix: 15, spy, results: notice, coming: true })!
    expect([counted.due, told.due]).toEqual([false, true])
    expect(told.high - told.low).toBeGreaterThan((counted.high - counted.low) * 1.2)
    expect(shareOutlook('SPY', { candles: spy, vix: 15, spy, coming: true })!.due).toBeNull()
  })
  it('leave early notices out of the usual move', () => {
    const closes = Array.from({ length: 800 }, () => 100), filed: number[] = []
    for (let q = 0; q < 9; q++) { const real = 60 + q * 80; filed.push(real - 14, real); for (let k = real; k < real + 5; k++) closes[k] = 110 }
    const results = filed.map(d => ({ date: iso(d), late: false }))
    expect(usualResultsMove(bars(closes), results)).toBe(10) // the quiet days of the notices would have halved it
  })
  it('average the last eight moves, up or down, and need all eight', () => {
    const closes = Array.from({ length: 430 }, () => 100), days = [10, 50, 90, 130, 170, 210, 250, 290, 330]
    days.forEach((d, i) => { for (let k = d; k < d + 5; k++) closes[k] = i === 0 ? 200 : i % 2 ? 110 : 90 })
    const results = days.map(d => ({ date: iso(d), late: false }))
    expect(usualResultsMove(bars(closes), results)).toBe(10) // the oldest, a double, has dropped out
    expect(usualResultsMove(bars(closes), results.slice(2))).toBeNull()
  })
})

describe('the chance of touching a level', () => {
  it('falls with distance and reads the tested table', () => {
    const down = [99.99, 95, 90, 85, 80, 40].map(l => touchChance(row(), l)!)
    expect(down).toEqual([...down].sort((a, b) => b - a))
    expect(touchChance(row(), 90)).toBeCloseTo(28.5, 0)
    expect(touchChance(row(), 110)).toBeCloseTo(36.3, 0)
    expect(down.at(-1)).toBe(0)
  })
  it('gives nothing for a level that is not a price', () => {
    expect(touchChance(row(), 0)).toBeNull(); expect(touchChance(row(), NaN)).toBeNull(); expect(touchWords(row(), -1)).toBeNull()
  })
  it('is said to the nearest five, and as the least to expect above a jumpy share', () => {
    expect([90, 99.5, 60, 78].map(l => touchWords(row(), l))).toEqual(['about 30 times in 100', 'about 95 times in 100', 'hardly ever', 'about 5 times in 100'])
    expect([110, 90].map(l => touchWords(row({ inTen: 7 }), l))).toEqual(['at least 35 times in 100', 'about 30 times in 100'])
  })
})

describe('the day the month ends', () => {
  it('counts 21 sessions of the share’s own exchange, holidays left out', () => {
    // New Year's Day and Martin Luther King Day are closed in New York; New Year's Day and the Boxing Day holiday (28 December) in London
    expect(monthEnd('2026-12-24')).toBe('2027-01-27')
    expect(monthEnd('2026-12-24', 'BP.L')).toBe('2027-01-27')
    expect(monthEnd('2026-03-02')).toBe('2026-03-31')
  })
})

describe('the list and the light', () => {
  it('averages the US shares only, and needs three', () => {
    expect(listFall([row({ beta: 1 }), row({ beta: 2 }), row({ beta: 1.5 }), row({ beta: null })])).toEqual({ fall: 8, shares: 3 })
    expect(listFall([row(), row()])).toBeNull()
  })
  it('red means rougher, never a fall ahead', () => {
    expect(LIGHT_ODDS.green.fall5).toBeLessThan(LIGHT_ODDS.amber.fall5); expect(LIGHT_ODDS.amber.fall5).toBeLessThan(LIGHT_ODDS.red.fall5)
    expect(LIGHT_ODDS.red.higher).toBeGreaterThan(50)
  })
})

describe('marking its own ranges', () => {
  const flat = (end: number, n = 30) => bars(Array.from({ length: n }, (_, i) => (i < 21 ? 100 : end)))
  const rows = (...symbols: string[]): OutlookBatch => ({ date: iso(0), rows: symbols.map(s => [s, iso(0), 100, 88, 114]) })
  const tapes: Record<string, Candle[]> = { IN: flat(105), LOW: flat(80), HIGH: flat(130), SHORT: flat(105, 21), SPLIT: flat(105).map(c => ({ ...c, c: c.c / 10 })), FELL: bars([100, 100, 60, 20]), STOPPED: bars([100]) }
  const mark = (batch: OutlookBatch, late?: boolean) => markBatch(batch, s => tapes[s], late)
  it('counts held, below and above after 21 sessions', () => {
    expect(mark(rows('IN', 'LOW', 'HIGH'))).toEqual({ n: 3, held: 1, below: 1, above: 1, lost: 0 })
  })
  it('waits until the month is over for every stock, even one out of many', () => {
    expect(mark(rows('SHORT'))).toBeNull()
    expect(mark(rows(...Array.from({ length: 30 }, () => 'IN'), 'GONE'))).toBeNull()
    expect(mark(rows(...Array.from({ length: 30 }, () => 'IN'), 'FELL'))).toBeNull()
  })
  it('a week on, counts a stock that fell and stopped trading as a miss, and owns up to those it cannot find', () => {
    expect(mark(rows('IN', 'IN', 'IN', 'FELL', 'GONE', 'STOPPED'), true)).toEqual({ n: 4, held: 3, below: 1, above: 0, lost: 2 })
  })
  it('marks nothing when most prices are missing: that is a source that is down', () => {
    expect(mark(rows('IN', 'GONE', 'GONE2'), true)).toBeNull()
  })
  it('is not fooled by a split', () => {
    expect(mark(rows('SPLIT'))).toEqual({ n: 1, held: 1, below: 0, above: 0, lost: 0 })
  })
})
