import type { Candle } from '../../../shared/types'
import { rsi } from '../../../shared/indicators'

// Macro shock sentinel: watches the assets that transmit world events into
// equities (oil, gold, VIX, dollar, natgas). Detects one-day shocks and
// unsustainable stretches; historical analogues turn "how far can it go"
// into measured base rates instead of guesses.

export interface MacroAsset {
  sym: string
  name: string
  shockPct: number // one-day move that counts as a shock
  news: string // what to search the news for — the symbol itself finds nothing
  watch: { up: string; down: string } // what usually moves when it rises / falls
  etps: string // LSE funds that follow it, leveraged and inverse; '' when there is none
}

// Tickers checked against Yahoo on 26 Dec 2026. The list used to name 3CRL.L and
// 3CRS.L, which do not exist, and offered SPXS.L — an ordinary S&P 500 fund — as
// a way to profit from a fall.
export const MACRO_ASSETS: MacroAsset[] = [
  {
    sym: 'CL=F', name: 'WTI Crude Oil', shockPct: 4, news: 'oil price',
    watch: { up: 'Oil producers such as Exxon Mobil (XOM), Chevron (CVX), Shell (SHEL.L) and BP (BP.L) usually gain. Airlines such as IAG (IAG.L) and the cruise line Carnival (CCL) usually suffer from dearer fuel.', down: 'Airlines such as IAG (IAG.L) and the cruise line Carnival (CCL) usually gain from cheaper fuel. Oil producers such as Exxon Mobil (XOM), Shell (SHEL.L) and BP (BP.L) usually suffer.' },
    etps: 'WisdomTree WTI Crude Oil 3x Daily Leveraged (3OIL.L) and 3x Daily Short (3OIS.L)',
  },
  {
    sym: 'GC=F', name: 'Gold', shockPct: 2.5, news: 'gold price',
    watch: { up: 'Gold miners, followed by the VanEck fund GDX, usually gain.', down: 'Gold miners, followed by the VanEck fund GDX, usually suffer.' },
    etps: 'WisdomTree Gold 3x Daily Leveraged (3GOL.L) and 3x Daily Short (3GOS.L)',
  },
  {
    sym: '^VIX', name: 'VIX', shockPct: 20, news: 'stock market volatility VIX',
    watch: { up: 'Fast-moving and smaller company shares are usually hit first. Steadier companies usually hold up better.', down: 'Fear is easing. Fast-moving shares usually recover first.' },
    etps: 'WisdomTree S&P 500 3x Daily Short (3USS.L)',
  },
  {
    sym: 'DX-Y.NYB', name: 'US Dollar Index', shockPct: 1.2, news: 'US dollar',
    watch: { up: 'US companies that sell abroad are usually squeezed. London-listed companies paid in dollars usually gain in pounds.', down: 'Commodities and emerging markets usually get some relief.' },
    etps: '',
  },
  {
    sym: 'NG=F', name: 'Natural Gas', shockPct: 6, news: 'natural gas price',
    watch: { up: 'Gas producers such as EQT (EQT) and Antero Resources (AR) usually gain. Energy suppliers are usually squeezed.', down: 'Heavy gas users and energy suppliers usually get some relief. Gas producers such as EQT (EQT) and Antero Resources (AR) usually suffer.' },
    etps: 'WisdomTree Natural Gas 3x Daily Leveraged (3NGL.L) and 3x Daily Short (3NGS.L)',
  },
]

export interface ShockEvent {
  kind: 'shock'
  sym: string
  name: string
  movePct: number
  dir: 'up' | 'down'
}

export interface StretchEvent {
  kind: 'stretch'
  sym: string
  name: string
  zScore: number
  rsi: number
  dir: 'up' | 'down'
}

export type MacroEvent = ShockEvent | StretchEvent

export function detectShock(asset: MacroAsset, candles: Candle[]): ShockEvent | null {
  if (candles.length < 2) return null
  const prev = candles[candles.length - 2].c
  const cur = candles[candles.length - 1].c
  const movePct = ((cur - prev) / prev) * 100
  if (Math.abs(movePct) < asset.shockPct) return null
  return { kind: 'shock', sym: asset.sym, name: asset.name, movePct: Math.round(movePct * 10) / 10, dir: movePct > 0 ? 'up' : 'down' }
}

/** Unsustainable extension: price >2.5σ from its 90-session mean with hot/cold RSI. */
export function detectStretch(asset: MacroAsset, candles: Candle[]): StretchEvent | null {
  if (candles.length < 100) return null
  const closes = candles.map(c => c.c)
  const window = closes.slice(-90)
  const mean = window.reduce((s, x) => s + x, 0) / window.length
  const sd = Math.sqrt(window.reduce((s, x) => s + (x - mean) ** 2, 0) / window.length)
  if (sd === 0) return null
  const z = (closes[closes.length - 1] - mean) / sd
  const r = rsi(closes)
  const lastRsi = r[r.length - 1]
  if (lastRsi == null) return null
  if (z >= 2.5 && lastRsi > 75) return { kind: 'stretch', sym: asset.sym, name: asset.name, zScore: Math.round(z * 10) / 10, rsi: Math.round(lastRsi), dir: 'up' }
  if (z <= -2.5 && lastRsi < 25) return { kind: 'stretch', sym: asset.sym, name: asset.name, zScore: Math.round(z * 10) / 10, rsi: Math.round(lastRsi), dir: 'down' }
  return null
}

export interface Analogues {
  n: number
  median5: number | null // median further move over the next 5 sessions (%)
  p75_5: number | null // 75th percentile — the "reasonable extension" ceiling
  median20: number | null
  maxExt5: number | null // the worst/best case seen
}

/** After every historical day that moved like today, what happened next? */
export function shockAnalogues(candles: Candle[], movePct: number, dir: 'up' | 'down'): Analogues {
  const thresh = Math.abs(movePct) * 0.75 // similar-or-bigger days, same direction
  const fwd5: number[] = []
  const fwd20: number[] = []
  for (let i = 1; i < candles.length - 1; i++) {
    const day = ((candles[i].c - candles[i - 1].c) / candles[i - 1].c) * 100
    if (dir === 'up' ? day >= thresh : day <= -thresh) {
      if (i + 5 < candles.length) fwd5.push(((candles[i + 5].c - candles[i].c) / candles[i].c) * 100)
      if (i + 20 < candles.length) fwd20.push(((candles[i + 20].c - candles[i].c) / candles[i].c) * 100)
    }
  }
  const q = (xs: number[], p: number) => {
    if (!xs.length) return null
    const s = [...xs].sort((a, b) => a - b)
    return Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10
  }
  return {
    n: fwd5.length,
    median5: q(fwd5, 0.5),
    p75_5: q(fwd5, dir === 'up' ? 0.75 : 0.25),
    median20: q(fwd20, 0.5),
    maxExt5: fwd5.length ? Math.round((dir === 'up' ? Math.max(...fwd5) : Math.min(...fwd5)) * 10) / 10 : null,
  }
}

// ---- is it a price move, or a change of contract? ----
//
// "NG=F" is not a price, it is whichever gas contract is nearest to expiry. When
// the feed moves on to the next month the last bar belongs to a new contract and
// the bar before it to the old one, and the gap between them reads as a crash.
// On 23, 24 and 25 December 2026 the app announced gas down 11.5%, 10.9% and
// 11.8%; the January contract had moved between -1% and -3%.

const CONTRACTS: Record<string, { root: string; venue: string }> = {
  'CL=F': { root: 'CL', venue: 'NYM' },
  'NG=F': { root: 'NG', venue: 'NYM' },
  'GC=F': { root: 'GC', venue: 'CMX' },
}
const MONTH_CODE = 'FGHJKMNQUVXZ'

/** The next four monthly contracts for a continuous future, nearest first. */
export function contractSymbols(sym: string, nowSec: number): string[] {
  const c = CONTRACTS[sym]
  if (!c) return []
  const now = new Date(nowSec * 1000)
  return [0, 1, 2, 3].map(k => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + k, 1))
    return `${c.root}${MONTH_CODE[d.getUTCMonth()]}${String(d.getUTCFullYear()).slice(2)}.${c.venue}`
  })
}

/** Re-read a futures shock on the single contract the price belongs to. Returns
 * the shock as that contract saw it, or null when that contract did not move
 * enough. Anything that is not a future, or whose contract cannot be found,
 * keeps the original reading. */
export async function confirmShock(asset: MacroAsset, shock: ShockEvent, lastPrice: number, nowSec: number, chart: (sym: string) => Promise<Candle[] | null>): Promise<ShockEvent | null> {
  const syms = contractSymbols(asset.sym, nowSec)
  if (!syms.length) return shock
  const found = (await Promise.all(syms.map(s => chart(s).catch(() => null))))
    .filter((c): c is Candle[] => !!c && c.length >= 2)
    .map(c => ({ c, gap: Math.abs(c[c.length - 1].c / lastPrice - 1) }))
    .filter(x => x.gap <= 0.015)
    .sort((a, b) => a.gap - b.gap)[0]
  return found ? detectShock(asset, found.c) : shock
}

/** The UTC date of the newest daily bar. A shock is news on the day of its own
 * bar and on no other: keyed by today's date instead, Friday's oil move was
 * announced again as "today" on Saturday, Sunday and Monday morning. */
export const lastBarDate = (candles: readonly Candle[]): string => new Date(candles[candles.length - 1].t * 1000).toISOString().slice(0, 10)
