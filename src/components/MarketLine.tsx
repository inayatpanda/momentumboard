import type { Candle } from '../../shared/types'
import { readMarket } from '../lib/skyline'

const day = (t: number) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(t * 1000))

/** Six months of the market with only its high, its low since, and now marked. */
export function MarketLine({ candles }: { candles: Candle[] }) {
  const m = readMarket(candles)
  if (!m) return null
  const w = 360, h = 150, c = candles.map(x => x.c), lo = Math.min(...c), hi = Math.max(...c)
  const X = (i: number) => (i / (c.length - 1)) * w, Y = (v: number) => h - ((v - lo) / (hi - lo || 1)) * h
  const iH = candles.findIndex(x => x.t === m.highAt), iL = candles.findIndex(x => x.t === m.lowAt), last = c.length - 1
  const anchor = (i: number) => (X(i) < 40 ? 'start' : X(i) > w - 44 ? 'end' : 'middle')
  const mark = (i: number, label: string, dy: number) => <g key={i}><circle cx={X(i)} cy={Y(c[i])} r="4" /><text x={X(i)} y={Y(c[i]) + dy} textAnchor={anchor(i)}>{Math.round(c[i])}<tspan className="dim"> {label}</tspan></text></g>
  // "now" sits clear of the low's own label when the two are close together
  const nowBelow = iL !== last && X(last) - X(iL) < 60 && Math.abs(Y(c[last]) - Y(c[iL])) < 30
  return (
    <svg className="market-line" viewBox={`-6 -24 ${w + 12} ${h + 48}`} role="img" aria-label={`US market fund, six months. High ${Math.round(m.high)} on ${day(m.highAt)}, low since then ${Math.round(m.low)} on ${day(m.lowAt)}, now ${Math.round(m.last)}.`}>
      <path d={c.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('')} />
      {iH !== last && mark(iH, day(m.highAt), -11)}
      {iL !== iH && iL !== last && mark(iL, day(m.lowAt), 21)}
      {mark(last, 'now', nowBelow || iH === last ? -26 : -12)}
    </svg>
  )
}
