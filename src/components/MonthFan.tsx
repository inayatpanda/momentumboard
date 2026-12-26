import { useState, type KeyboardEvent, type PointerEvent } from 'react'
import type { Candle } from '../../shared/types'
import type { ShareOutlook } from '../../shared/engine/outlook'
import { plainDay, sessionsAhead } from '../lib/outlook'
import { useWide } from '../lib/useWide'

const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 10)
const short = (day: string) => plainDay(day).replace(/^(\d+ \w{3})\w*$/, '$1')

/** Two months of price, then how far it may go in the next. The range widens
 * with the square root of time: tested after 3, 5, 10, 15 and 21 sessions, and
 * it held 79 to 81 times in 100 at each. */
export function MonthFan({ outlook: o, candles, price, near }: { outlook: ShareOutlook; candles: readonly Candle[]; price: (n: number) => string; near: (n: number) => string }) {
  const [at, setAt] = useState<number | null>(null)
  const wide = useWide(900), W = wide ? 540 : 332, H = wide ? 250 : 215, right = 56, top = 16, bottom = 28
  const past = candles.filter(c => iso(c.t) <= o.asOf).slice(-42), ahead = sessionsAhead(o.asOf, o.sym)
  if (past.length < 10) return null
  const last = past.length - 1, all = last + ahead.length
  const lo = Math.log(o.low / o.price), hi = Math.log(o.high / o.price)
  const reach = (end: number, k: number) => o.price * Math.exp(end * Math.sqrt(k / ahead.length))
  const seen = [...past.map(c => c.c), o.low, o.high], min = Math.min(...seen), max = Math.max(...seen)
  const X = (i: number) => (i / all) * (W - right), Y = (v: number) => top + (1 - (v - min) / (max - min || 1)) * (H - top - bottom)
  const line = (pts: [number, number][]) => pts.map(([i, v], n) => `${n ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('')
  const steps = [0, ...ahead.map((_, i) => i + 1)]
  const upper = steps.map(k => [last + k, reach(hi, k)] as [number, number]), lower = steps.map(k => [last + k, reach(lo, k)] as [number, number])
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    setAt(Math.max(0, Math.min(all, Math.round(((e.clientX - box.left) / box.width) * W / (W - right) * all))))
  }
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -all, End: all }[e.key]
    if (step) { e.preventDefault(); setAt(Math.max(0, Math.min(all, (at ?? last) + step))) }
  }
  const k = at == null ? 0 : at - last
  const read = at == null ? null : k <= 0 ? `${plainDay(iso(past[at].t))}: closed at ${price(past[at].c)}` : `${plainDay(ahead[k - 1])}: likely between ${near(reach(lo, k))} and ${near(reach(hi, k))}`
  return (
    <figure className="month-fan">
      <figcaption>{read ?? 'Slide along the chart to read any day.'}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="slider" tabIndex={0} aria-valuemin={0} aria-valuemax={all} aria-valuenow={at ?? last} aria-valuetext={read ?? `${plainDay(o.asOf)}: closed at ${price(o.price)}`} onKeyDown={key} aria-label={`Price since ${plainDay(iso(past[0].t))}, now ${price(o.price)}, then the likely range, which ends between ${near(o.low)} and ${near(o.high)} on ${plainDay(ahead[ahead.length - 1])}.`}
        onPointerMove={move} onPointerDown={move} onPointerLeave={e => { if (e.pointerType === 'mouse') setAt(null) /* a tap keeps its reading */ }}>
        <line className="month-axis" x1={X(last)} x2={X(last)} y1={top - 8} y2={H - bottom + 6} />
        <path className="month-area" d={`${line(upper)}${line([...lower].reverse()).replace('M', 'L')}Z`} />
        <path className="month-edge" d={line(upper)} /><path className="month-edge" d={line(lower)} />
        <path className="month-past" d={line(past.map((c, i) => [i, i === last ? o.price : c.c]))} />
        {at != null && <line className="month-cross" x1={X(at)} x2={X(at)} y1={top - 8} y2={H - bottom + 6} />}
        <circle className="month-now" cx={X(last)} cy={Y(o.price)} r="5" />
        <text className="month-end" x={W - right + 8} y={Y(o.high) + 5}>{near(o.high)}</text>
        <text className="month-end" x={W - right + 8} y={Y(o.low) + 5}>{near(o.low)}</text>
        <text className="month-date" x="0" y={H - 6}>{short(iso(past[0].t))}</text>
        <text className="month-date" x={X(last)} y={H - 6} textAnchor="middle">{short(o.asOf)}</text>
        <text className="month-date" x={W - right} y={H - 6} textAnchor="middle">{short(ahead[ahead.length - 1])}</text>
      </svg>
    </figure>
  )
}
