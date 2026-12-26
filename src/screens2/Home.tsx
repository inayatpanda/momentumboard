// TODAY: the first screen. The reader's own stocks against the market as a
// skyline, then what changed, the market itself, the news, the ideas on trial
// with their true record, and this morning's report. Every part is a short
// look at a page that holds the whole of it.

import { useMemo, useState } from 'react'
import { Link } from 'wouter'
import { MarketLine } from '../components/MarketLine'
import { Skyline } from '../components/Skyline'
import { useStockDirectory } from '../lib/stockDirectory'
import { stockName } from '../../shared/stockNames'
import { getReportJson } from '../lib/api'
import { getBoardSlice, getTrial } from '../lib/apiViews'
import { splitBoardRows } from '../lib/boardTaxonomy'
import { fmtPct } from '../lib/format'
import { readLead } from '../lib/reportLead'
import { buildSkyline, MARKET, marketSentence, readMarket, signName, SKY_SPANS, spanOf, whatChanged, type SkySpanId } from '../lib/skyline'
import { trialVerdict } from '../lib/trial'
import { usePullRefresh } from '../lib/usePullRefresh'
import { useSeries } from '../lib/useSeries'
import { useSlice } from '../lib/useSlice'
import { useWatchlist } from '../lib/useWatchlist'
import { useWide } from '../lib/useWide'
import { EventRadarStrip } from './parts/EventRadarStrip'
import { IntradayFlagsStrip } from './parts/IntradayFlagsStrip'
import { MarketLight } from './parts/MarketLight'
import { RefreshStrip } from './parts/RefreshStrip'
import { SessionLine } from './parts/SessionLine'
import { TodayHeadlines } from './parts/TodayHeadlines'
import '../styles/home.css'

const SPAN_KEY = 'mb-sky-span'
const savedSpan = (): SkySpanId => { try { return spanOf(localStorage.getItem(SPAN_KEY) as SkySpanId).id } catch { return '1m' } }

export default function Home() {
  const { items, loaded } = useWatchlist()
  const symbols = useMemo(() => items.map(i => i.symbol), [items])
  const wanted = useMemo(() => symbols.filter(s => s !== MARKET), [symbols])
  const { series: own, failed, busy, refresh: refreshSeries } = useSeries(wanted)
  const { series: market, refresh: refreshMarket } = useSeries([MARKET], '6mo')
  const series = useMemo(() => ({ ...own, ...market }), [own, market])
  const { data: directory } = useStockDirectory()
  const { data: slice, refreshing, refresh: refreshBoard } = useSlice('board', getBoardSlice)
  const { data: trial } = useSlice('trial', getTrial)
  const { data: report } = useSlice('reports', () => getReportJson())
  const [spanId, setSpanId] = useState<SkySpanId>(savedSpan)
  const span = spanOf(spanId), wide = useWide(900)
  const names = useMemo(() => new Map(directory?.rows.map(r => [r.sym, r.name])), [directory])
  const nameOf = useMemo(() => (s: string) => signName(s, stockName(s, names.get(s))), [names])

  const ready = !busy || wanted.every(s => own[s])
  const sky = useMemo(() => buildSkyline(ready ? symbols : [], series, span.sessions), [ready, symbols, series, span])
  const changes = useMemo(() => (ready ? whatChanged(symbols, series) : []), [ready, symbols, series])
  const spy = market[MARKET], read = spy ? readMarket(spy) : null
  const lead = useMemo(() => (report ? readLead(report.html) : null), [report])
  const blob = slice?.board ?? null, sized = splitBoardRows(blob?.board ?? []).sized
  const refresh = () => { refreshSeries(); refreshMarket(); refreshBoard() }
  const { pull } = usePullRefresh(refresh)
  const total = sky.ahead.length + sky.behind.length
  const missing = [...new Set([...sky.missing, ...failed.filter(s => !own[s])])]
  const pick = (id: SkySpanId) => { setSpanId(id); try { localStorage.setItem(SPAN_KEY, id) } catch { /* the choice still holds for this visit */ } }

  return (
    <div className="home">
      <RefreshStrip refreshing={refreshing || busy} pull={pull} onRefresh={refresh} />
      <section className="home-sky" aria-label="Your stocks against the market">
        <Skyline data={sky} nameOf={nameOf} height={wide ? 560 : 590} head={wide ? 96 : 132} loading={!loaded || (busy && !total)} />
        <header className="home-head">
          <h1>{total ? <>{sky.ahead.length} above water, {sky.behind.length} below</> : loaded && !items.length ? 'Build your skyline' : 'Your stocks'}</h1>
          <p>{total ? <>The promenade is the US market. Each building is one of your stocks, {span.words}.</> : loaded && !items.length ? 'Add a stock and it becomes a building here.' : 'Loading your prices…'}</p>
          <SessionLine generatedAt={null} />
        </header>
        <div className="home-spans" role="group" aria-label="Time">
          {SKY_SPANS.map(s => <button key={s.id} type="button" aria-pressed={s.id === spanId} onClick={() => pick(s.id)}>{s.label}</button>)}
          <Link href="/stocks?view=discover" className="home-add" aria-label="Add a stock">+ Add</Link>
        </div>
      </section>

      <div className="home-grid">
        <section className="home-part">
          <h2>What changed for you</h2>
          {changes.length ? <ul className="home-list">{changes.map(c => <li key={c.symbol}><Link href={`/stock/${c.symbol}`}><strong>{c.title(nameOf(c.symbol))}</strong><span>{c.detail}</span></Link></li>)}</ul>
            : <p className="home-quiet">{busy || !loaded ? 'Checking your stocks…' : 'Add stocks to your list to see what changes.'}</p>}
          {missing.length > 0 && <p className="home-quiet">No price yet for {missing.map(nameOf).join(', ')}.</p>}
          <IntradayFlagsStrip blob={slice?.intradayFlags ?? null} />
          <Link href="/stocks" className="home-more">See all your stocks</Link>
        </section>

        <section className="home-part">
          <h2>The market itself</h2>
          {read && spy ? <><p>{marketSentence(read)}</p><MarketLine candles={spy} /></> : <div className="skeleton" style={{ height: 190 }} />}
          <MarketLight blob={blob} />
        </section>

        <section className="home-part">
          <h2>Ideas on trial</h2>
          {trial && <p>{trialVerdict(trial).text}</p>}
          {sized.length > 0 ? <ul className="home-list">{sized.slice(0, 4).map(r => <li key={r.id}><Link href={`/stock/${r.sym}`}><strong>{nameOf(r.sym)}</strong><span>{r.side === 'long' ? 'The app expects a rise' : 'The app expects a fall'}</span></Link></li>)}</ul>
            : blob && <p className="home-quiet">No idea passed the checks today.</p>}
          <Link href="/ideas" className="home-more">See the ideas and their record</Link>
        </section>

        <section className="home-part home-report">
          <h2>The morning report</h2>
          {lead ? <Link href="/more/paper" className="home-report-link"><strong>{lead.title}</strong><span>{lead.stand}</span></Link> : <p className="home-quiet">The report arrives at about 06:40.</p>}
          <Link href="/more/paper" className="home-more">Read the report</Link>
        </section>

        <section className="home-part home-news">
          <h2>In the news</h2>
          <TodayHeadlines />
          <EventRadarStrip radar={slice?.eventRadar} />
          <Link href="/intel" className="home-more">Open the news</Link>
        </section>
      </div>
      {sky.marketMove != null && <p className="home-foot">The market is measured by the S&amp;P 500 fund (SPY): {fmtPct(sky.marketMove)} {span.words}. Prices come from the last close, or from today while the market is open.</p>}
    </div>
  )
}
