// THE MONTH AHEAD on Today: how far the market and the reader's own stocks may
// move by a named day. Never which way: that was tested, and nothing could tell.

import { useState } from 'react'
import { Link } from 'wouter'
import { LIGHT_ODDS, listFall, monthEnd, type MarketOutlook, type ShareOutlook } from '../../../shared/engine/outlook'
import { MARKET } from '../../lib/skyline'
import { closeDays, plainDay, signed, useOutlook } from '../../lib/outlook'
import { useWatchlist } from '../../lib/useWatchlist'
import { useWide } from '../../lib/useWide'
import { DataStatus } from './DataStatus'
import '../../styles/month.css'

/** the nearest ten points: as exact as the sums deserve */
const tens = (n: number) => (Math.round(n / 10) * 10).toLocaleString('en-GB')

function Bar({ o, min, max }: { o: Pick<ShareOutlook, 'price' | 'low' | 'high'>; min: number; max: number }) {
  const at = (v: number) => ((v - min) / (max - min)) * 100, lo = o.low / o.price - 1, hi = o.high / o.price - 1
  return <><span className="month-ends num">{signed(lo)} to {signed(hi)}</span>
    <span className="month-track" aria-hidden="true"><i style={{ left: `${at(lo)}%`, width: `${at(hi) - at(lo)}%` }} /><u style={{ left: `${at(0)}%` }} /></span></>
}

/** Every range on one scale, the market first and then the biggest mover. */
export function MonthBars({ market, rows, nameOf }: { market: MarketOutlook | null; rows: ShareOutlook[]; nameOf: (symbol: string) => string }) {
  const [all, setAll] = useState(false)
  const first = useWide(900) ? 15 : 6, shown = all ? rows : rows.slice(0, first), scale = [...(market ? [market] : []), ...shown]
  if (!scale.length) return null
  const min = Math.min(...scale.map(o => o.low / o.price - 1)), max = Math.max(...scale.map(o => o.high / o.price - 1))
  return (
    <>
      <ul className="month-list">
        {market && <li className="month-market"><span className="month-row"><strong>S&amp;P 500</strong><Bar o={market} min={min} max={max} /></span></li>}
        {shown.map(o => <li key={o.sym}><Link href={`/stock/${o.sym}`} className="month-row"><strong>{nameOf(o.sym)}{o.due && <em> results due</em>}</strong><Bar o={o} min={min} max={max} /></Link></li>)}
      </ul>
      {rows.length > first && <button type="button" className="month-all" aria-expanded={all} onClick={() => setAll(v => !v)}>{all ? 'Show fewer' : `Show all ${rows.length} stocks`}</button>}
    </>
  )
}

export default function MonthAhead({ nameOf, light }: { nameOf: (symbol: string) => string; light?: string | null }) {
  const { items, loaded } = useWatchlist()
  const symbols = items.map(i => i.symbol).filter(s => s !== MARKET)
  const { data, error, refresh, refreshing } = useOutlook(loaded ? (symbols.length ? symbols : [MARKET]) : [])
  const rows = Object.values(data?.rows ?? {}).filter(o => o.sym !== MARKET).sort((a, b) => b.move - a.move)
  const late = (data?.waiting ?? []).filter(s => s !== MARKET)
  const m = data?.market ?? null, fall = listFall(rows), odds = LIGHT_ODDS[light as keyof typeof LIGHT_ODDS]
  const none = Object.entries(data?.none ?? {}), coins = none.filter(([, why]) => why === 'coin').map(([s]) => s), young = none.filter(([, why]) => why !== 'coin').map(([s]) => s)
  return (
    <section className="home-part home-month">
      <div className="month-top">
        <h2>The month ahead</h2>
        {m && <p>The S&amp;P 500 is likely to be between <strong className="num">{tens(m.low)}</strong> and <strong className="num">{tens(m.high)}</strong> on {plainDay(monthEnd(m.asOf))}. It closed at <span className="num">{Math.round(m.price).toLocaleString('en-GB')}</span> on {plainDay(m.asOf)}.</p>}
      </div>
      {!loaded || !data ? (error ? <DataStatus label="The month ahead" error={error} refresh={refresh} refreshing={refreshing} /> : <div className="skeleton" style={{ height: 230 }} />) : <>
        <div className="month-bars">
          <MonthBars market={m} rows={rows} nameOf={nameOf} />
          {rows.length > 0 && <p className="home-quiet">Each bar is how far the price may move by then. The mark is the close on {closeDays(rows)}.{rows.some(o => o.due) && ' Results make a month rougher, so those bars are wider.'}
            {coins.length > 0 && ` No range for ${coins.map(nameOf).join(' or ')}: this was never tested on coins.`}
            {young.length > 0 && ` No range yet for ${young.map(nameOf).join(' or ')}: it takes a year of recent prices.`}</p>}
          {late.length > 0 && <p className="home-quiet">No prices came through for {late.map(nameOf).join(', ')}. They are asked for again later.</p>}
        </div>
        <div className="month-more">
          {fall && <p>If the US market fell 5%, your {fall.shares} US stocks would fall about <strong className="num">{fall.fall}%</strong> on average.</p>}
          {odds && <p>The light is {light}. On days like that, a fall of 5% or more came within a month <strong className="num">{odds.fall5} times in 100</strong>. (Green 12, amber 20, red 30.)</p>}
          <details className="company-detail"><summary>How far to trust this</summary>
            <p>Ranges like these have held about 8 months in 10 since 2019, and about 7 in 10 for the jumpiest stocks. When they fail, many fail together, usually in a sudden fall.</p>
            <p>They say how far, never which way. Nothing tested on prices back to 1998 could tell which way. Nor can the light: a month later the market was higher 62 or 63 times in 100, whatever its colour.</p>
          </details>
          <Link href="/record" className="home-more">See what was tested</Link>
        </div>
      </>}
    </section>
  )
}
