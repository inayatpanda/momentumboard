// THE SKYLINE'S ARITHMETIC. The promenade is the US market (the S&P 500 fund);
// every watched stock is a building. Its height is one number: how many
// percentage points the stock is ahead of, or behind, the market over the
// chosen time. Ahead stands above the promenade, behind goes below the water,
// and both halves share one scale so two buildings of equal height always mean
// the same distance from the market.

import type { Candle } from '../../shared/types'

export const MARKET = 'SPY'

export const SKY_SPANS = [
  { id: '1w', label: '1 week', sessions: 5, words: 'over five trading days' },
  { id: '1m', label: '1 month', sessions: 21, words: 'over a month' },
  { id: '3m', label: '3 months', sessions: 62, words: 'over three months' },
] as const
export type SkySpan = (typeof SKY_SPANS)[number]
export type SkySpanId = SkySpan['id']
export const spanOf = (id: SkySpanId): SkySpan => SKY_SPANS.find(s => s.id === id) ?? SKY_SPANS[1]

/** Percentage move from the last close at or before `from` to the newest close.
 * Matching on time, never on position, is what lets a London share or a coin
 * that trades every day be compared with a market that does not. */
export function moveSince(candles: readonly Candle[], from: number): number | null {
  if (candles.length < 2) return null
  let start: Candle | null = null
  for (const c of candles) {
    if (c.t <= from) start = c
    else break
  }
  // A series that begins a little after the market's first day still counts;
  // one that begins weeks later (a new listing) has no honest comparison.
  start ??= candles[0].t - from <= 5 * 86_400 ? candles[0] : null
  const end = candles[candles.length - 1]
  if (!start || start === end || !(start.c > 0) || !(end.c > 0)) return null
  return (end.c / start.c - 1) * 100
}

export interface Building {
  symbol: string
  /** percentage points against the market: + ahead, − behind */
  lead: number
  move: number
}

export interface Skyline {
  ahead: Building[]
  behind: Building[]
  /** watched names with no usable prices for this span */
  missing: string[]
  marketMove: number | null
}

const DAY = 86_400
/** End of the UTC day a bar belongs to: exchanges stamp the same day at different hours. */
const dayEnd = (t: number) => Math.floor(t / DAY) * DAY + DAY - 1

export function buildSkyline(symbols: readonly string[], series: Record<string, readonly Candle[] | undefined>, sessions: number): Skyline {
  const market = series[MARKET] ?? []
  const names = symbols.filter(s => s !== MARKET)
  if (market.length < 2) return { ahead: [], behind: [], missing: [], marketMove: null }
  const from = dayEnd(market[Math.max(0, market.length - 1 - sessions)].t)
  const marketMove = moveSince(market, from)
  const ahead: Building[] = [], behind: Building[] = [], missing: string[] = []
  for (const symbol of names) {
    const rows = series[symbol]
    if (!rows) continue // still loading
    const move = moveSince(rows, from)
    if (move == null || marketMove == null) { missing.push(symbol); continue }
    const lead = move - marketMove
    ;(lead >= 0 ? ahead : behind).push({ symbol, lead, move })
  }
  ahead.sort((a, b) => b.lead - a.lead)
  behind.sort((a, b) => a.lead - b.lead)
  return { ahead, behind, missing, marketMove }
}

/** Tallest in the middle, falling away to both sides: the shape a city makes. */
export function asCity<T>(tallestFirst: readonly T[]): T[] {
  const left: T[] = [], right: T[] = []
  tallestFirst.forEach((x, i) => (i % 2 ? right : left).push(x))
  return [...left.reverse(), ...right]
}

export interface MarketRead { last: number; high: number; highAt: number; low: number; lowAt: number; fromHighPct: number; wonBackPct: number | null }

/** Where the market stands against its own last six months. `wonBackPct` is how
 * much of the fall from the high to the following low has been regained. */
export function readMarket(candles: readonly Candle[]): MarketRead | null {
  if (candles.length < 20) return null
  let h = 0
  candles.forEach((c, i) => { if (c.c >= candles[h].c) h = i })
  let l = h
  for (let i = h; i < candles.length; i++) if (candles[i].c < candles[l].c) l = i
  const last = candles[candles.length - 1].c, high = candles[h].c, low = candles[l].c
  return { last, high, highAt: candles[h].t, low, lowAt: candles[l].t, fromHighPct: (last / high - 1) * 100, wonBackPct: high - low > high * 0.03 && l < candles.length - 1 ? ((last - low) / (high - low)) * 100 : null }
}

/** One plain sentence about the market, from the figures alone. */
export function marketSentence(m: MarketRead): string {
  const day = (t: number) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(t * 1000))
  if (m.fromHighPct > -1) return 'The US market is at or close to its highest point in six months.'
  if (m.wonBackPct == null) return `The US market is ${Math.abs(m.fromHighPct).toFixed(1)}% below its ${day(m.highAt)} high.`
  const share = m.wonBackPct >= 95 ? 'Nearly all' : m.wonBackPct > 55 ? 'More than half' : m.wonBackPct >= 45 ? 'About half' : m.wonBackPct >= 20 ? 'Some' : 'Very little'
  return `${share} of the fall since ${day(m.highAt)} has been won back. The market is ${Math.abs(m.fromHighPct).toFixed(1)}% below that high.`
}

export interface Change { symbol: string; title: (name: string) => string; detail: string }

const pct = (n: number) => `${Math.abs(n).toFixed(1)}%`

/** What changed for the reader's own list, most telling first, one line a stock. */
export function whatChanged(symbols: readonly string[], series: Record<string, readonly Candle[] | undefined>, limit = 4): Change[] {
  const names = symbols.filter(s => s !== MARKET && (series[s]?.length ?? 0) > 25)
  const out: Change[] = [], used = new Set<string>()
  const add = (symbol: string | undefined, title: Change['title'], detail: string) => {
    if (!symbol || used.has(symbol) || out.length >= limit) return
    used.add(symbol); out.push({ symbol, title, detail })
  }
  const week = buildSkyline(symbols, series, 5), month = buildSkyline(symbols, series, 21)
  const w = [...week.ahead, ...week.behind].sort((a, b) => b.move - a.move)
  if (w.length) {
    const best = w[0], worst = w[w.length - 1], up = w.filter(x => x.move > 0).length, only = w.length === 1
    if (worst.move < 0) add(worst.symbol, n => `${n} fell ${pct(worst.move)}`, only ? 'Over five trading days' : up === w.length - 1 ? `The only one of your ${w.length} to fall over five trading days` : 'The biggest fall on your list over five trading days')
    if (best.move > 0) add(best.symbol, n => `${n} rose ${pct(best.move)}`, only ? 'Over five trading days' : 'The biggest rise on your list over five trading days')
  }
  for (const s of names) {
    const c = series[s]!, last = c[c.length - 1].c, before = c.slice(0, -1).map(x => x.c)
    if (last > Math.max(...before)) add(s, n => `${n} is at a three-month high`, 'Its highest close in the last three months')
    else if (last < Math.min(...before)) add(s, n => `${n} is at a three-month low`, 'Its lowest close in the last three months')
  }
  const lead = month.ahead[0], lag = month.behind[0]
  if (lead) add(lead.symbol, n => `${n} is ${lead.move >= 0 ? 'up' : 'down'} ${pct(lead.move)} in a month`, 'The biggest lead over the market on your list')
  if (lag) add(lag.symbol, n => `${n} is ${lag.move >= 0 ? 'up' : 'down'} ${pct(lag.move)} in a month`, 'The furthest behind the market on your list')
  return out
}

const SUFFIX = /[,.]?\s+(inc|incorporated|corp|corporation|company|co|plc|ltd|limited|holdings?|group|platforms|technologies|technology|n\.?v|s\.?a|a\.?g|se|the|class [a-z]|ordinary shares?|common stock|trust|etf)\.?$/i
const SHORT: Record<string, string> = { QQQ: 'Nasdaq 100', SPY: 'S&P 500', DIA: 'Dow Jones', IWM: 'Small firms', GOOGL: 'Alphabet', GOOG: 'Alphabet C', AMD: 'AMD', 'RR.L': 'Rolls-Royce', CEG: 'Constellation', XOM: 'ExxonMobil', JPM: 'JPMorgan', IBM: 'IBM', AMZN: 'Amazon' }
/** A name short enough to be a sign on a building; the ticker when nothing else fits. */
export function signName(symbol: string, name: string | null | undefined, max = 15): string {
  if (SHORT[symbol]) return SHORT[symbol]
  let n = (name ?? '').replace(/\s*\(.*?\)\s*/g, ' ').trim()
  for (let i = 0; i < 4 && SUFFIX.test(n); i++) n = n.replace(SUFFIX, '').trim()
  if (n.length > max) n = n.split(/\s+/).slice(0, 2).join(' ')
  if (n.length > max) n = n.split(/\s+/)[0]
  return n && n.length <= max ? n : symbol.replace(/-USD$|\.L$/, '')
}
