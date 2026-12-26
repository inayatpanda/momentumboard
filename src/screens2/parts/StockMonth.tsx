// THE MONTH AHEAD on a stock's own page: the likely range drawn on from its
// price, what results days do to it, and where ordinary movement would hit a
// loss limit. How far, never which way.

import { useState } from 'react'
import { Link } from 'wouter'
import { monthEnd, touchWords } from '../../../shared/engine/outlook'
import { MonthFan } from '../../components/MonthFan'
import { getCandles } from '../../lib/api'
import { fmtPrice } from '../../lib/format'
import { limitRows, nearPrice, plainDay, rescaled, useOutlook } from '../../lib/outlook'
import { useSlice } from '../../lib/useSlice'
import { DataStatus } from './DataStatus'
import '../../styles/month.css'

const NONE = {
  coin: 'Coins were never tested, so no range is given.',
  young: 'It needs a year of prices before a range can be worked out.',
  quiet: 'There is no recent price to work from.',
}

export default function StockMonth({ sym, currency }: { sym: string; currency?: string | null }) {
  const { data, error, refresh, refreshing } = useOutlook([sym])
  const { data: chart, error: noChart } = useSlice(`candles:${sym}:3mo`, () => getCandles(sym, '3mo'))
  const [typed, setTyped] = useState('')
  // never a guess at the currency: London prices are in pence, some of them in dollars
  const unit = currency || chart?.quote?.currency || (chart || noChart ? '' : null), near = (n: number) => nearPrice(n, unit ?? '')
  const row = data?.rows[sym], o = row && unit != null ? rescaled(row, chart?.candles) : null, pence = unit === 'GBp'
  const mine = Number(typed.replace(/[^\d.]/g, '')) * (pence && typed.includes('£') ? 100 : 1)
  const away = o && mine > 0 ? Math.round(Math.abs(mine / o.price - 1) * 100) : 0
  return (
    <section className="dossier-chart month" aria-label="The month ahead">
      <div className="dossier-section-head"><h2>The month ahead</h2></div>
      {o ? <div className="month-two">
        <div>
          <p className="month-say">Likely to be between <strong className="num">{near(o.low)}</strong> and <strong className="num">{near(o.high)}</strong> on {plainDay(monthEnd(o.asOf, sym))}.</p>
          {chart?.candles && <MonthFan outlook={o} candles={chart.candles} price={n => (unit ? fmtPrice(n, unit) : near(n))} near={near} />}
          <p>Ranges like this have held about {o.inTen} months in 10. This says how far, never which way: <Link href="/record">that was tested, and nothing could tell</Link>.</p>
          {(o.results != null || o.due) && <p>{o.due && 'Results are probably due within the month, so the range is wider. '}{o.results != null && <>Its last eight results days moved the price <strong className="num">{o.results}%</strong> on average, up or down.</>}</p>}
        </div>
        <div className="month-limit">
          <h3>Where would a loss limit be hit by ordinary movement?</h3>
          <table>
            <thead><tr><th>A limit at</th><th>That is</th><th>Is touched about</th></tr></thead>
            <tbody>{limitRows(o).map(r => <tr key={r.often}><td className="num">{near(r.price)}</td><td className="num">{Math.round(r.below * 100)}% below</td><td>{r.often}</td></tr>)}</tbody>
          </table>
          <label className="month-try">Try your own price{pence && ', in pence'}<input inputMode="decimal" value={typed} onChange={e => setTyped(e.target.value)} placeholder={String(Number((o.price * (1 - o.move)).toPrecision(3)))} /></label>
          <p role="status">{!(mine > 0) ? 'Type a price to see how often ordinary movement would reach it.' : mine === o.price ? `That is the close on ${plainDay(o.asOf)}.` : <>Ordinary movement reaches that price within a month: <strong>{touchWords(o, mine)}</strong>. It is {away}% {mine < o.price ? 'below' : 'above'} the close on {plainDay(o.asOf)}.</>}</p>
        </div>
      </div>
        : data?.none[sym] ? <p>{NONE[data.none[sym]]}</p>
        : !row && (error || (data && !refreshing)) ? <DataStatus label="The month ahead" error={error ?? 'failed'} refresh={refresh} refreshing={refreshing} />
        : <div className="skeleton" style={{ height: 260 }} />}
    </section>
  )
}
