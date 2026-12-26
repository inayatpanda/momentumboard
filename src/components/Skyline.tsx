// THE SKYLINE (owner, 26 Dec 2026: "a skyline over water view like Marine
// Drive Mumbai with buildings above and below"). The promenade is the US
// market. A watched stock ahead of it is a building on the front; one behind
// it goes down into the water. One building a stock, so a longer list makes a
// bigger city rather than a tangle of crossing lines.
//
// The picture is decoration over plain links: the svg is hidden from screen
// readers and every building has an ordinary link laid over it that says the
// name and the figure in words.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'wouter'
import { asCity, type Building, type Skyline as SkylineData } from '../lib/skyline'
import '../styles/skyline.css'

const MIN_PITCH = 31, MAX_WIDTH = 92, ROAD = 13, LABEL = 19, SILL = 17

const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0 }
/** The printed length of a sign, near enough to keep the figure clear of it. */
const signLength = (s: string) => [...s].reduce((n, c) => n + (/[ilj.,' ]/.test(c) ? 3.7 : /[tfr-]/.test(c) ? 4.8 : /[mw]/.test(c) ? 10.4 : /[MW&]/.test(c) ? 11 : /[A-Z]/.test(c) ? 8.9 : /\d/.test(c) ? 7.6 : 7), 0)
export const points = (n: number) => `${n > 0.049 ? '+' : n < -0.049 ? '−' : ''}${Math.abs(n).toFixed(Math.abs(n) >= 99.95 ? 0 : 1)}`

/** How far in from each side the wall stands, at height v of h. */
const STYLES: ((v: number, h: number) => number)[] = [
  () => 0,
  (v, h) => (v > h * 0.9 ? 0.3 : v > h * 0.74 ? 0.15 : 0),
  () => 0,
  (v, h) => (v > h - 11 ? 0.34 : 0),
  (v, h) => (v > h * 0.82 ? 0.12 : 0),
]

interface Placed { b: Building; name: string; x: number; w: number; base: number; h: number; dir: 1 | -1; style: number; tone: number; long: number; inside: boolean; body: string; lit: string; dark: string; bands: string; tip: number }

function place(b: Building, name: string, i: number, pitch: number, off: number, h: number, dir: 1 | -1, base: (x: number) => number): Placed {
  const seed = hash(b.symbol), w = Math.min(MAX_WIDTH, pitch * 0.86), x = off + i * pitch + (pitch - w) / 2, y0 = base(x + w / 2)
  const style = h < 44 ? 0 : seed % 5, inset = (v: number) => STYLES[style](v, h) * w
  const Y = (v: number) => +(y0 - dir * v).toFixed(1), X = (u: number) => +(x + u).toFixed(1)
  // the outline: up one side, across the roof, down the other
  const steps = [0]; for (let v = 1; v <= h; v++) if (inset(v) !== inset(v - 1)) steps.push(v)
  const r = Math.min(style === 2 ? 14 : style === 4 ? w * 0.38 : 2, w / 2, h / 2), top = inset(h)
  let left = '', right = ''
  steps.forEach((v, k) => { const u = inset(v), end = steps[k + 1] ?? h - r; left += `L${X(u)} ${Y(v)}L${X(u)} ${Y(end)}`; right = `L${X(w - u)} ${Y(end)}L${X(w - u)} ${Y(v)}` + right })
  const body = `M${X(0)} ${Y(-3)}${left}Q${X(top)} ${Y(h)} ${X(top + r)} ${Y(h)}L${X(w - top - r)} ${Y(h)}Q${X(w - top)} ${Y(h)} ${X(w - top)} ${Y(h - r)}${right}L${X(w)} ${Y(-3)}Z`
  const long = signLength(name)
  // the name runs up the wall as a sign when the wall is tall enough for it
  const inside = h * (style === 1 ? 0.76 : 1) - SILL - 7 > long
  const half = inside ? 9.5 : 0, cols: number[] = []
  for (let u = 5; u + 3.4 <= w / 2 - half - 1; u += 7.4) cols.push(u, w - u - 3.4)
  let lit = '', dark = '', bands = ''
  for (let v = 13, n = 0; v < h - 8; v += 9.6, n++) cols.forEach((u, c) => {
    if (u < inset(v) + 3 || u > w - inset(v) - 6) return
    const cell = `M${X(u)} ${Y(v)}h3.4v${-dir * 4.8}h-3.4z`
    if (((seed >> ((n * 3 + c * 5) % 23)) & 3) !== 0) lit += cell; else dark += cell
  })
  if (style === 2) for (let v = 18; v < h - 12; v += 19.2) bands += `M${X(0)} ${Y(v - 8)}H${X(w)}`
  return { b, name, x, w, base: y0, h, dir, style, tone: (seed >> 7) % 5, long, inside, body, lit, dark, bands, tip: h + (inside ? 0 : long + 11) }
}

function Tower({ t, order }: { t: Placed; order: number }) {
  const cx = t.x + t.w / 2, at = (v: number) => t.base - t.dir * v
  const nameV = t.inside ? SILL + Math.min(16, Math.max(0, (t.h - SILL - 7 - t.long) / 2)) : t.h + 7
  return (
    <g className={`sky-b ${t.dir === 1 ? 'ahead' : 'behind'} tone${t.tone}`} style={{ '--n': order } as React.CSSProperties}>
      <g className="sky-rise" style={{ transformOrigin: `${cx}px ${t.base}px` }}>
        <path className="sky-body" d={t.body} />
        {t.bands && <path className="sky-bands" d={t.bands} />}
        <path className="sky-dark" d={t.dark} />
        <path className="sky-lit" d={t.lit} />
      </g>
      {/* rotated so that it always reads upwards, above the water and below it */}
      <text className={t.inside ? 'sky-name on' : 'sky-name'} textAnchor={t.dir === 1 ? 'start' : 'end'} transform={`translate(${cx + 4.6} ${at(nameV)}) rotate(-90)`}>{t.name}</text>
      <text className="sky-pts" x={cx} y={t.dir === 1 ? at(t.tip) - 6 : at(t.tip) + 15} textAnchor="middle">{points(t.b.lead)}</text>
    </g>
  )
}

export function Skyline({ data, nameOf, height, head = 122, foot = 62, loading = false }: {
  data: SkylineData
  nameOf: (symbol: string) => string
  /** the whole picture, header included */
  height: number
  /** room kept clear at the top for the heading */
  head?: number
  /** … and at the bottom, for the buttons */
  foot?: number
  loading?: boolean
}) {
  const box = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(390)
  useLayoutEffect(() => {
    const el = box.current; if (!el) return
    const read = () => { if (el.clientWidth) setWidth(el.clientWidth) }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(read); ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const most = Math.max(data.ahead.length, data.behind.length)
  const inner = Math.max(width, most * MIN_PITCH + 16), pans = inner > width + 1

  const scene = useMemo(() => {
    const sag = Math.min(16, width * 0.026)
    const curve = (x: number) => sag * (1 - ((x / inner) * 2 - 1) ** 2)
    const names = new Map([...data.ahead, ...data.behind].map(b => [b.symbol, nameOf(b.symbol)]))
    // Room each half needs beyond the bars: a sign that does not fit on its
    // wall stands on the roof, so small leads need the longest names cleared.
    const room = height - head - ROAD - sag - foot - 40
    const hi = Math.max(0, ...data.ahead.map(b => b.lead)), lo = Math.max(0, ...data.behind.map(b => -b.lead)), span = hi + lo || 1
    const share = data.ahead.length && data.behind.length ? Math.min(0.66, Math.max(0.34, hi / span)) : data.ahead.length ? 0.8 : 0.2
    const up = room * share, down = room * (1 - share), base0 = head + LABEL + up
    // one scale for both halves: equal heights always mean equal distances
    const per = Math.min(hi ? (up - LABEL - 10) / hi : Infinity, lo ? (down - LABEL - 10) / lo : Infinity, 26)
    const wall = (lead: number) => 10 + Math.abs(lead) * (Number.isFinite(per) ? per : 0)
    const row = (list: Building[], dir: 1 | -1) => {
      const city = asCity(list), pad = 8, pitch = Math.min(140, (inner - pad * 2) / Math.max(1, city.length)), off = (inner - pitch * city.length) / 2
      const base = (x: number) => base0 + curve(x) + (dir === 1 ? 0 : ROAD + 4)
      return city.map((b, i) => place(b, names.get(b.symbol) ?? b.symbol, i, pitch, off, wall(b.lead), dir, base))
    }
    const line = (dy: number) => { let d = ''; for (let i = 0; i <= 24; i++) { const x = (inner / 24) * i; d += `${i ? 'L' : 'M'}${x.toFixed(1)} ${(base0 + curve(x) + dy).toFixed(1)}` } return d }
    const lamps: [number, number][] = []
    const gap = 27, n = Math.floor(inner / gap)
    for (let i = 0; i < n; i++) { const x = (i + 0.5) * (inner / n); lamps.push([x, base0 + curve(x)]) }
    // palms stand along the road where no building is behind them
    const taken = [...row(data.ahead, 1)].map(t => [t.x - 9, t.x + t.w + 9])
    const palms = lamps.filter((_, i) => i % 2 === 1).map(([x, y]) => [x + gap / 2, y] as [number, number]).filter(([x]) => x < inner - 6 && !taken.some(([a, b]) => x > a && x < b))
    return { palms, ahead: row(data.ahead, 1), behind: row(data.behind, -1), line, lamps, base0, sag }
  }, [data, nameOf, height, head, foot, width, inner])

  // open a wide city in the middle, where its tallest buildings are
  useEffect(() => { const el = scroller.current; if (el && pans) el.scrollLeft = (inner - width) / 2 }, [pans, inner, width])

  const all = [...scene.ahead, ...scene.behind], seaTop = scene.base0 + 2
  return (
    <div className="sky" ref={box} style={{ height }} data-loading={loading || undefined}>
      <div className="sky-air" style={{ height: seaTop + scene.sag }} />
      <div className="sky-sea" style={{ top: seaTop }} />
      <div className="sky-pan" ref={scroller} data-pans={pans || undefined}>
        <div style={{ position: 'relative', width: inner, height }}>
          <svg width={inner} height={height} viewBox={`0 0 ${inner} ${height}`} aria-hidden="true">
            <defs>
              <radialGradient id="sky-glow"><stop offset="0" stopColor="var(--lamp)" stopOpacity=".85" /><stop offset=".35" stopColor="var(--lamp)" stopOpacity=".28" /><stop offset="1" stopColor="var(--lamp)" stopOpacity="0" /></radialGradient>
              <linearGradient id="sky-streak" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--lamp)" stopOpacity=".6" /><stop offset="1" stopColor="var(--lamp)" stopOpacity="0" /></linearGradient>
            </defs>
            {/* Malabar Hill across the bay */}
            <path className="sky-hill" d={`M0 ${scene.base0 + 6}V${scene.base0 - 26}C${inner * 0.1} ${scene.base0 - 52} ${inner * 0.24} ${scene.base0 - 44} ${inner * 0.36} ${scene.base0 - 18}S${inner * 0.74} ${scene.base0 - 8} ${inner} ${scene.base0 - 20}V${scene.base0 + 6}Z`} />
            {/* the water beside the wall follows the curve of the road */}
            <path className="sky-bay" d={`${scene.line(ROAD - 1)}L${inner} ${height}L0 ${height}Z`} />
            <g>{scene.behind.map((t, i) => <Tower key={t.b.symbol} t={t} order={i} />)}</g>
            <g className="sky-ripples">{Array.from({ length: 9 }, (_, i) => {
              const y = scene.base0 + 30 + i * ((height - scene.base0 - 40) / 9), a = 2.2 + (i % 3)
              let d = `M${-60 + (i % 4) * 14} ${y.toFixed(1)}`
              for (let x = -60; x < inner + 60; x += 48) d += `q12 ${-a} 24 0t24 0`
              return <path key={i} d={d} strokeDasharray={`${70 + i * 17} ${40 + ((i * 31) % 70)}`} style={{ animationDelay: `${-i * 1.7}s` }} />
            })}</g>
            <g>{scene.ahead.map((t, i) => <Tower key={t.b.symbol} t={t} order={i} />)}</g>
            <g className="sky-palms">{scene.palms.map(([x, y], i) => <path key={i} transform={`translate(${x} ${y - 4}) scale(${i % 3 === 1 ? 1.15 : 0.92})`} d="M0 0Q1.5-9 .5-18M.5-18Q-6-22-10-16M.5-18Q-4-26-11-24M.5-18Q1-27 6-29M.5-18Q7-24 12-20M.5-18Q7-19 9-12M.5-18Q-5-18-7-11" />)}</g>
            {/* the road, the sea wall and the Queen's Necklace */}
            <path className="sky-road" d={`${scene.line(-2)}`} strokeWidth={ROAD} />
            <path className="sky-wall" d={`${scene.line(ROAD - 5)}`} />
            <g className="sky-lamps">{scene.lamps.map(([x, y], i) => <g key={i}><rect x={x - 1} y={y + ROAD - 1} width="2" height={34 + (i % 3) * 12} fill="url(#sky-streak)" /><circle cx={x} cy={y - 9} r="10" fill="url(#sky-glow)" /><path d={`M${x} ${y + 3}V${y - 9}`} /><circle className="sky-bulb" cx={x} cy={y - 9} r="1.9" /></g>)}</g>
          </svg>
          {all.map(t => {
            const reach = t.tip + LABEL, top = t.dir === 1 ? t.base - reach : t.base - 2
            return <Link key={t.b.symbol} href={`/stock/${t.b.symbol}`} className="sky-hit" style={{ left: t.x - 1, width: t.w + 2, top, height: Math.max(44, reach) }}
              aria-label={`${t.name}, ${Math.abs(t.b.lead).toFixed(1)} points ${t.b.lead >= 0 ? 'ahead of' : 'behind'} the market`} />
          })}
        </div>
      </div>
    </div>
  )
}
