// TODAY: the first screen. The reader's own stocks against the market as a
// skyline, then what changed, the market itself, the news, the ideas on trial
// with their true record, and this morning's report. Every part is a short
// look at a page that holds the whole of it.

import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { Link } from 'wouter'
import { MarketLine } from '../components/MarketLine'
import { Skyline } from '../components/Skyline'
import { useStockDirectory } from '../lib/stockDirectory'
import { stockName } from '../../shared/stockNames'
import { getBoardSlice } from '../lib/apiViews'
import { fmtPct } from '../lib/format'
import { buildSkyline, MARKET, marketSentence, readMarket, signName, SKY_SPANS, spanOf, whatChanged, type SkySpanId } from '../lib/skyline'
import { usePullRefresh } from '../lib/usePullRefresh'
import { useSeries } from '../lib/useSeries'
import { useSlice } from '../lib/useSlice'
import { useWatchlist } from '../lib/useWatchlist'
import { useWide } from '../lib/useWide'
import { DataStatus } from './parts/DataStatus'
import { IntradayFlagsStrip } from './parts/IntradayFlagsStrip'
import { MarketLight } from './parts/MarketLight'
import { ChunkRecoveryBoundary } from '../shell/ChunkRecoveryBoundary'
import { RefreshStrip } from './parts/RefreshStrip'
import { SessionLine } from './parts/SessionLine'
import '../styles/home.css'

const HomeBelow = lazy(() => import('./parts/HomeBelow'))

const SPAN_KEY = 'mb-sky-span'
const savedSpan = (): SkySpanId => { try { return spanOf(localStorage.getItem(SPAN_KEY) as SkySpanId).id } catch { return '1m' } }

export default function Home() {
  const { items, loaded } = useWatchlist()
  const symbols = useMemo(() => items.map(i => i.symbol), [items])
  const wanted = useMemo(() => symbols.filter(s => s !== MARKET), [symbols])
  const { series: own, failed, busy, refresh: refreshSeries } = useSeries(wanted)
  const { series: market, failed: marketFailed, busy: marketBusy, refresh: refreshMarket } = useSeries([MARKET], '6mo')
  const series = useMemo(() => ({ ...own, ...market }), [own, market])
  const { data: directory } = useStockDirectory()
  const { data: slice, refreshing, refresh: refreshBoard } = useSlice('board', getBoardSlice)
  const [spanId, setSpanId] = useState<SkySpanId>(savedSpan)
  const span = spanOf(spanId), wide = useWide(900)
  const names = useMemo(() => new Map(directory?.rows.map(r => [r.sym, r.name])), [directory])
  const nameOf = useMemo(() => (s: string) => signName(s, stockName(s, names.get(s))), [names])

  // Drawn once every stock is settled, one way or the other, or after three
  // seconds with whatever has arrived: one slow or dead stock never holds the rest.
  const [waited, setWaited] = useState(false)
  useEffect(() => { const t = setTimeout(() => setWaited(true), 3000); return () => clearTimeout(t) }, [])
  const ready = waited || !busy || wanted.every(s => own[s] || failed.includes(s))
  const sky = useMemo(() => buildSkyline(ready ? symbols : [], series, span.sessions), [ready, symbols, series, span])
  const changes = useMemo(() => (ready ? whatChanged(symbols, series) : []), [ready, symbols, series])
  const spy = market[MARKET], read = spy ? readMarket(spy) : null
  const blob = slice?.board ?? null, noMarket = !spy && !marketBusy && marketFailed.length > 0
  const refresh = () => { refreshSeries(); refreshMarket(); refreshBoard() }
  const { pull } = usePullRefresh(refresh)
  const total = sky.ahead.length + sky.behind.length
  const missing = [...new Set([...sky.missing, ...failed.filter(s => !own[s])])]
  // what the sky says while there is no city to count
  const quiet = !loaded ? 'Loading your prices…'
    : !items.length ? 'Add a stock and it becomes a building here.'
    : noMarket ? 'The market’s own prices could not be loaded, so there is nothing to measure against yet.'
    : busy || marketBusy ? 'Loading your prices…'
    : !wanted.length ? 'The promenade is the market fund you follow. Add a stock to see it beside the market.'
    : 'There are no prices for your stocks yet.'
  const pick = (id: SkySpanId) => { setSpanId(id); try { localStorage.setItem(SPAN_KEY, id) } catch { /* the choice still holds for this visit */ } }

  return (
    <div className="home">
      <RefreshStrip refreshing={refreshing || busy} pull={pull} onRefresh={refresh} />
      <section className="home-sky" aria-label="Your stocks against the market">
        <Skyline data={sky} nameOf={nameOf} height={wide ? 560 : 590} head={wide ? 96 : 132} loading={!loaded || (busy && !total)} />
        <header className="home-head">
          <h1>{total ? <>{sky.ahead.length} above water, {sky.behind.length} below</> : loaded && !items.length ? 'Build your skyline' : 'Your stocks'}</h1>
          <p>{total ? <>The promenade is the US market. Each building is one of your stocks, {span.words}.</> : quiet}</p>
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
            : <p className="home-quiet">{!loaded || (busy && !ready) ? 'Checking your stocks…' : wanted.length ? 'Nothing of note in the last five trading days.' : 'Add stocks to your list to see what changes.'}</p>}
          {missing.length > 0 && <p className="home-quiet">No price yet for {missing.map(nameOf).join(', ')}.</p>}
          <IntradayFlagsStrip blob={slice?.intradayFlags ?? null} />
          <Link href="/stocks" className="home-more">See all your stocks</Link>
        </section>

        <section className="home-part">
          <h2>The market itself</h2>
          {read && spy ? <><p>{marketSentence(read)}</p><MarketLine candles={spy} /></> : noMarket ? <DataStatus label="Market prices" error="failed" refresh={refreshMarket} refreshing={marketBusy} /> : <div className="skeleton" style={{ height: 190 }} />}
          <MarketLight blob={blob} />
        </section>

        <ChunkRecoveryBoundary><Suspense fallback={<div className="home-part"><div className="skeleton" style={{ height: 190 }} /></div>}>
          <HomeBelow slice={slice} nameOf={nameOf} />
        </Suspense></ChunkRecoveryBoundary>
      </div>
      {sky.marketMove != null && <p className="home-foot">The market is measured by the S&amp;P 500 fund (SPY): {fmtPct(sky.marketMove)} {span.words}. Prices come from the last close, or from today while the market is open.</p>}
    </div>
  )
}
