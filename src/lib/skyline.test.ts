import { describe, expect, it } from 'vitest'
import type { Candle } from '../../shared/types'
import { asCity, buildSkyline, marketSentence, moveSince, readMarket, signName, whatChanged } from './skyline'

const DAY = 86_400, T0 = Date.UTC(2026, 8, 1, 14, 30) / 1000
/** one bar a day at the given closes */
const bars = (closes: number[], start = T0, hour = 0): Candle[] => closes.map((c, i) => ({ t: start + i * DAY + hour * 3600, o: c, h: c, l: c, c, v: 1 }))
const flat = (n: number, last: number) => [...Array(n - 1).fill(100), last]

describe('the skyline', () => {
  it('stands a stock ahead of the market above the promenade and one behind it below', () => {
    const sky = buildSkyline(['SPY', 'UP', 'DOWN'], { SPY: bars(flat(30, 102)), UP: bars(flat(30, 110)), DOWN: bars(flat(30, 99)) }, 21)
    expect(sky.marketMove).toBeCloseTo(2)
    expect(sky.ahead.map(b => [b.symbol, Math.round(b.lead)])).toEqual([['UP', 8]])
    expect(sky.behind.map(b => [b.symbol, Math.round(b.lead)])).toEqual([['DOWN', -3]])
  })

  it('puts a stock that rose less than the market below the water: the market is the measure, not zero', () => {
    const sky = buildSkyline(['SLOW'], { SPY: bars(flat(30, 105)), SLOW: bars(flat(30, 101)) }, 21)
    expect(sky.behind[0].symbol).toBe('SLOW')
    expect(sky.behind[0].move).toBeCloseTo(1)
  })

  it('never draws the market as a building of its own', () => {
    const sky = buildSkyline(['SPY'], { SPY: bars(flat(30, 105)) }, 21)
    expect([...sky.ahead, ...sky.behind, ...sky.missing]).toEqual([])
  })

  it('compares by date, so a coin that trades at weekends starts from the same day as the market', () => {
    const market = bars(flat(30, 100)).filter((_, i) => i % 7 < 5)
    const coin = bars([...Array(20).fill(50), ...Array(9).fill(100), 110])
    const from = market[market.length - 1 - 5].t
    const start = coin.filter(c => c.t <= Math.floor(from / DAY) * DAY + DAY - 1).pop()!
    expect(buildSkyline(['BTC-USD'], { SPY: market, 'BTC-USD': coin }, 5).ahead[0].move).toBeCloseTo((110 / start.c - 1) * 100)
  })

  it('lists a stock with no honest comparison as missing instead of inventing a height', () => {
    const sky = buildSkyline(['NEW', 'GONE', 'WAIT'], { SPY: bars(flat(60, 105)), NEW: bars([10, 20], T0 + 58 * DAY), GONE: [], WAIT: undefined }, 21)
    expect(sky.missing).toEqual(['NEW', 'GONE'])
    expect(sky.ahead).toEqual([])
  })

  it('moveSince refuses a series with nothing after the start', () => {
    expect(moveSince(bars([100, 110]), T0 + 5 * DAY)).toBeNull()
  })

  it('sets the tallest in the middle and keeps every building', () => {
    expect(asCity([9, 8, 7, 6, 5])).toEqual([5, 7, 9, 8, 6])
    expect(asCity(Array.from({ length: 31 }, (_, i) => i)).sort((a, b) => a - b)).toHaveLength(31)
  })
})

describe('the market in words', () => {
  const climbBack = (to: number) => readMarket(bars([...Array(20).fill(700), 780, 740, 700, to]))!
  it('says how much of a fall has been won back', () => {
    expect(marketSentence(climbBack(750))).toBe('More than half of the fall since 21 September has been won back. The market is 3.8% below that high.')
    expect(marketSentence(climbBack(705))).toMatch(/^Very little of the fall/)
  })
  it('says so when the market is at its high', () => {
    expect(marketSentence(readMarket(bars([...Array(25).fill(700), 701]))!)).toMatch(/at or close to its highest point/)
  })
})

describe('what changed', () => {
  it('names each stock once, and calls out the only one that fell', () => {
    const series = { SPY: bars(flat(40, 100)), A: bars(flat(40, 95)), B: bars(flat(40, 120)), C: bars(flat(40, 101)) }
    const changes = whatChanged(['SPY', 'A', 'B', 'C'], series)
    expect(new Set(changes.map(c => c.symbol)).size).toBe(changes.length)
    expect(changes[0].title('Alpha')).toBe('Alpha fell 5.0%')
    expect(changes[0].detail).toBe('The only one of your 3 to fall over five trading days')
  })
  it('has nothing to say about an empty list', () => expect(whatChanged([], {})).toEqual([]))
})

describe('names on buildings', () => {
  it('shortens a company name to a sign, and falls back to the ticker', () => {
    expect(signName('META', 'Meta Platforms, Inc.')).toBe('Meta')
    expect(signName('IMB.L', 'Imperial Brands PLC')).toBe('Imperial Brands')
    expect(signName('AZN.L', null)).toBe('AZN')
    expect(signName('XYZ', 'Extraordinarilylongsinglename')).toBe('XYZ')
  })
})
