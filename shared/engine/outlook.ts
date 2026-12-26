import type { Candle } from '../types'
import { isTradingDay } from '../marketSessions'
import { exchangeFor, isCryptoSymbol } from '../symbols'

// HOW FAR, NOT WHICH WAY.
//
// Free price data cannot say whether a share will rise or fall next month: every
// signal tried on 626 S&P 500 companies since 1998 failed its marks, and so did
// a blend of them. How FAR a share may move can be said, and this file says it.
//
// One number does the work: the movement to expect over the next 21 sessions,
// from how the share has moved lately (a week, a month, a quarter, a year), the
// market's own fear gauge (VIX), and whether results are due. The range, and the
// chance of touching a loss limit, are read off that number.
//
// The settings below were fitted on S&P 500 members, 2001 to 2026. Fitted on
// earlier years only, the range then held 79 times in 100 from 2019 to 2026, and
// 79 on 335 London and smaller US shares it had never seen. It fails together:
// on one date in ten it held for fewer than 63 shares in 100.
//
// Pure: no clock, no fetching.

export const OUTLOOK_VERSION = 'outlook-v1'
export const OUTLOOK_SESSIONS = 21

/** Weights: constant, 5-, 21-, 63- and 252-session movement, VIX, the market's
 * 21-session movement and, in the second set, results due. */
const PLAIN = { w: [-1.2477, 0.1027, 0.1234, 0.348, 0.2037, 0.2606, -0.0789], ends: [-1.246, 1.345] }
const DATED = { w: [-1.3364, 0.1017, 0.1735, 0.3021, 0.1974, 0.2687, -0.0834, 0.1774], due: [-1.279, 1.39], clear: [-1.22, 1.319] }
/** The S&P 500 itself: constant, 5-, 21- and 63-session movement, VIX. */
const INDEX = { w: [-4.2275, 0.0643, 0.0482, 0.0377, 0.8722], ends: [-1.147, 1.26] }

/** Share of months in which the day's low (or high) got as far as AT times the
 * expected movement below (or above) the starting price. */
const AT = [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2, 2.25, 2.5, 2.75, 3, 3.25, 3.5, 3.75, 4, 4.25, 4.5, 4.75, 5]
const DOWN = [0.96, 0.891, 0.803, 0.716, 0.635, 0.562, 0.494, 0.433, 0.378, 0.329, 0.285, 0.246, 0.212, 0.182, 0.156, 0.135, 0.116, 0.099, 0.085, 0.073, 0.064, 0.044, 0.031, 0.022, 0.016, 0.012, 0.009, 0.007, 0.006, 0.005, 0.004, 0.003, 0.003]
const UP = [0.976, 0.93, 0.866, 0.8, 0.733, 0.665, 0.598, 0.534, 0.473, 0.416, 0.363, 0.314, 0.27, 0.231, 0.197, 0.166, 0.14, 0.118, 0.099, 0.082, 0.068, 0.043, 0.027, 0.018, 0.011, 0.007, 0.005, 0.004, 0.003, 0.002, 0.001, 0.001, 0.001]

/** What followed each colour of the market light, 2000 to 2026: how often the
 * S&P 500 closed 5% or more lower at some point in the next 21 sessions, and
 * how often it was higher at the end. */
export const LIGHT_ODDS = {
  green: { fall5: 12, higher: 62 },
  amber: { fall5: 20, higher: 63 },
  red: { fall5: 30, higher: 63 },
} as const

/** Funds that ARE the S&P 500 in dollars, so they get its settings and its range. */
const SP500 = new Set(['SPY', 'VOO', 'IVV', 'SPLG', 'SPYM'])

/** At or above this yearly movement the range has held nearer 7 times in 10. */
const JUMPY = 0.6
/** Results 42 or more sessions ago means the next are due within the month (right 90 times in 100). */
const DUE_AFTER = 42
const TOO_OLD = 75
/** Some companies file an early notice under the same heading a few weeks before the results themselves. */
const NOTICE = 30

export interface ResultsDay {
  /** the day the results were filed */
  date: string
  /** filed after the close, so the next session is the first that can know */
  late: boolean
}

export interface ShareOutlook {
  sym: string
  /** the close everything is measured from */
  asOf: string
  price: number
  low: number
  high: number
  /** expected movement over 21 sessions, as a share of the price */
  move: number
  /** how many months in 10 the range has held for shares like this */
  inTen: 8 | 7
  /** results expected within the 21 sessions; null when nothing says */
  due: boolean | null
  /** average size of the last eight results-day moves, in % */
  results: number | null
  /** how far it has moved for each 1% the US market moved, US shares only */
  beta: number | null
}

export interface MarketOutlook {
  asOf: string
  price: number
  low: number
  high: number
  move: number
}

const day = (c: Candle) => new Date(c.t * 1000).toISOString().slice(0, 10)
const round = (n: number, dp: number) => Number(n.toFixed(dp))

/** The day the month ends: 21 sessions of this exchange after `asOf`. */
export function monthEnd(asOf: string, sym = 'SPY'): string {
  const exchange = exchangeFor(sym)
  let at = Date.parse(`${asOf}T12:00:00Z`)
  for (let left = OUTLOOK_SESSIONS; left > 0; ) {
    at += 86_400_000
    if (isTradingDay(exchange, new Date(at).toISOString().slice(0, 10))) left--
  }
  return new Date(at).toISOString().slice(0, 10)
}

/** Yearly movement over the last `sessions` returns. */
function movement(closes: readonly number[], sessions: number): number | null {
  if (closes.length < sessions + 1) return null
  let sum = 0
  for (let i = closes.length - sessions; i < closes.length; i++) sum += Math.log(closes[i] / closes[i - 1]) ** 2
  return Math.sqrt((sum / sessions) * 252)
}

const expected = (weights: readonly number[], inputs: readonly number[]) =>
  Math.exp(weights[0] + inputs.reduce((sum, x, i) => sum + weights[i + 1] * x, 0)) * Math.sqrt(OUTLOOK_SESSIONS / 252)

/** Expected movement of one share, or null without close to a year of prices. */
export function shareMove(closes: readonly number[], vix: number, spy: readonly number[], due: boolean | null): number | null {
  const year = movement(closes, Math.min(252, closes.length - 1)), market = movement(spy, 21)
  if (closes.length < 231 || closes.some(c => !(c > 0)) || year == null || !market || !(vix > 0)) return null
  const inputs = [5, 21, 63].map(n => Math.log(Math.max(0.03, movement(closes, n)!)))
  inputs.push(Math.log(Math.max(0.03, year)), Math.log(vix), Math.log(market))
  return due == null ? expected(PLAIN.w, inputs) : expected(DATED.w, [...inputs, due ? 1 : 0])
}

/** Expected movement of the S&P 500 itself, or null without three months of prices. */
function indexMove(closes: readonly number[], vix: number): number | null {
  if (closes.length < 64 || closes.some(c => !(c > 0)) || !(vix > 0)) return null
  const move = expected(INDEX.w, [Math.log(Math.max(0.02, movement(closes, 5)!)), Math.log(movement(closes, 21)!), Math.log(movement(closes, 63)!), Math.log(vix)])
  return Number.isFinite(move) ? move : null
}

/** The S&P 500 over the next 21 sessions. */
export function marketOutlook(candles: readonly Candle[], vix: number): MarketOutlook | null {
  const last = candles.at(-1), move = indexMove(candles.map(c => c.c), vix)
  if (!last || move == null) return null
  return { asOf: day(last), price: last.c, low: round(last.c * Math.exp(INDEX.ends[0] * move), 2), high: round(last.c * Math.exp(INDEX.ends[1] * move), 2), move: round(move, 4) }
}

/** Index of the first bar that can know the results. */
const firstToKnow = (dates: readonly string[], r: ResultsDay) => {
  const i = dates.findIndex(d => (r.late ? d > r.date : d >= r.date))
  return i < 0 ? dates.length : i
}

/** Are results due within 21 sessions? Null when the last ones are unknown or too old to count from. */
export function resultsDue(candles: readonly Candle[], results: readonly ResultsDay[] | null | undefined): boolean | null {
  if (!results?.length) return null
  const dates = candles.map(day), known = results.map(r => firstToKnow(dates, r)).filter(i => i < dates.length)
  if (!known.length) return null
  const ago = dates.length - 1 - Math.max(...known)
  return ago > TOO_OLD ? null : ago >= DUE_AFTER
}

/** How big the last eight results days have been, up or down, in %: from the
 * close before to the close after, which catches a report filed either side of
 * the bell. A filing followed by another within 30 sessions was an early notice,
 * not the results, and is left out. */
export function usualResultsMove(candles: readonly Candle[], results: readonly ResultsDay[] | null | undefined): number | null {
  const dates = candles.map(day), filed = [...new Set((results ?? []).map(r => firstToKnow(dates, r)))].sort((a, b) => a - b)
  const days = filed.filter((at, i) => i === filed.length - 1 || filed[i + 1] - at > NOTICE)
  const moves = days.filter(i => i >= 1 && i + 1 < candles.length).slice(-8).map(i => Math.abs(candles[i + 1].c / candles[i - 1].c - 1) * 100)
  return moves.length === 8 ? round(moves.reduce((a, b) => a + b, 0) / 8, 1) : null
}

/** 252-session beta against the US market fund, on the days both traded. The two
 * are walked side by side by day number: matching days as text took most of the
 * ten milliseconds a request is given. */
export function marketBeta(candles: readonly Candle[], spy: readonly Candle[]): number | null {
  const dayNo = (c: Candle) => Math.floor(c.t / 86_400), own: number[] = [], market: number[] = []
  for (let i = candles.length - 1, k = spy.length - 1; i >= 0 && k >= 0 && own.length < 253; ) {
    const apart = dayNo(candles[i]) - dayNo(spy[k])
    if (apart > 0) i--
    else if (apart < 0) k--
    else { own.push(candles[i--].c); market.push(spy[k--].c) }
  }
  if (own.length < 231) return null
  const x: number[] = [], y: number[] = []
  for (let i = 1; i < own.length; i++) { x.push(Math.log(market[i - 1] / market[i])); y.push(Math.log(own[i - 1] / own[i])) }
  const mean = x.reduce((a, b) => a + b, 0) / x.length, spread = x.reduce((sum, v) => sum + (v - mean) ** 2, 0)
  return spread > 0 ? round(x.reduce((sum, v, i) => sum + (v - mean) * y[i], 0) / spread, 2) : null
}

/** One share's month ahead. `candles` are finished daily bars, oldest first.
 * `coming` is true when the calendar of company results has this one in the next
 * fortnight. It speaks first: on the days it changed the answer, the range held
 * 80 times in 100 with it and 71 without (605 companies, 2019 to 2026).
 * Coins are refused: none of this was tested on them. */
export function shareOutlook(sym: string, input: { candles: readonly Candle[]; vix: number; spy: readonly Candle[]; results?: readonly ResultsDay[] | null; usual?: number | null; coming?: boolean }): ShareOutlook | null {
  const { candles, vix, spy } = input, last = candles.at(-1), market = spy.at(-1)
  if (isCryptoSymbol(sym) || !last || !market || market.t - last.t > 6 * 86_400) return null
  const closes = candles.map(c => c.c), index = SP500.has(sym), due = index ? null : input.coming || resultsDue(candles, input.results)
  const move = index ? indexMove(closes, vix) : shareMove(closes, vix, spy.map(c => c.c), due)
  if (move == null || !Number.isFinite(move)) return null
  const [lo, hi] = index ? INDEX.ends : due == null ? PLAIN.ends : due ? DATED.due : DATED.clear
  return {
    sym, asOf: day(last), price: last.c,
    low: round(last.c * Math.exp(lo * move), 4), high: round(last.c * Math.exp(hi * move), 4), move: round(move, 4),
    inTen: !index && movement(closes, Math.min(252, closes.length - 1))! >= JUMPY ? 7 : 8,
    due, results: input.usual ?? null, beta: exchangeFor(sym) === 'US' ? marketBeta(candles, spy) : null,
  }
}

/** Times in 100 that an ordinary month touches `level` at some point, nothing else assumed. */
export function touchChance(o: Pick<ShareOutlook, 'price' | 'move'>, level: number): number | null {
  if (!(level > 0) || !(o.price > 0) || !(o.move > 0)) return null
  const at = Math.abs(level / o.price - 1) / o.move, table = level > o.price ? UP : DOWN
  if (at >= AT[AT.length - 1]) return 0
  const i = AT.findIndex(x => x > at) - 1
  return 100 * (table[i] + ((at - AT[i]) / (AT[i + 1] - AT[i])) * (table[i + 1] - table[i]))
}

/** The same in words, to the nearest 5: on shares never seen the sums were good
 * to about 4 in 100. Above a jumpy share they ran 2 to 9 low at every distance
 * tried, so there the number is given as the least to expect. */
export function touchWords(o: Pick<ShareOutlook, 'price' | 'move' | 'inTen'>, level: number): string | null {
  const chance = touchChance(o, level)
  if (chance == null) return null
  if (chance < 2.5) return 'hardly ever'
  return `${o.inTen === 7 && level > o.price ? 'at least' : 'about'} ${Math.min(95, Math.round(chance / 5) * 5)} times in 100`
}

/** Average fall of a list's US shares when the US market falls 5%, to the
 * nearest 1%. The average proved right (said 8.5%, was 8.6%); half of all lists
 * of ten missed by more than a point, and single shares vary far too much to print. */
export function listFall(rows: readonly ShareOutlook[]): { fall: number; shares: number } | null {
  const betas = rows.flatMap(r => (r.beta == null ? [] : [r.beta]))
  return betas.length < 3 ? null : { fall: Math.round((betas.reduce((a, b) => a + b, 0) / betas.length) * 5), shares: betas.length }
}

// --- its own record ---------------------------------------------------------

/** One week's ranges: symbol, the close they were made from, its day, low, high. */
export interface OutlookBatch {
  date: string
  rows: [sym: string, asOf: string, price: number, low: number, high: number][]
  marked?: { n: number; held: number; below: number; above: number; lost: number }
}

/** Mark a week's ranges once 21 sessions have passed. Null until then.
 *
 * It waits for every share, because the ones that go missing are often the ones
 * that fell. With `late` (a week on) a share that stopped trading is marked at
 * its last price, as it was in the study, and one with no price left is counted
 * as lost and shown. More lost than found is a price source that is down, so
 * nothing is marked. A split since is undone by comparing the old close with the
 * same day's bar now. */
export function markBatch(batch: OutlookBatch, candlesOf: (sym: string) => readonly Candle[] | null | undefined, late = false): OutlookBatch['marked'] | null {
  const out = { n: 0, held: 0, below: 0, above: 0, lost: 0 }
  for (const [sym, asOf, price, low, high] of batch.rows) {
    const candles = candlesOf(sym) ?? [], from = candles.findIndex(c => day(c) === asOf), last = candles.length - 1
    const end = from < 0 ? undefined : candles[from + OUTLOOK_SESSIONS] ?? (late && last > from ? candles[last] : undefined)
    if (!end && !late) return null
    if (!end) { out.lost++; continue }
    const now = end.c * (price / candles[from].c)
    out.n++
    if (now < low) out.below++
    else if (now > high) out.above++
    else out.held++
  }
  return out.n > out.lost ? out : null
}
