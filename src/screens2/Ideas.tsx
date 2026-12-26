import { ContextTrialPanel } from './parts/ContextTrialPanel'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'wouter'
import { useSlice } from '../lib/useSlice'
import { isNewSince, useNoteSeen, useSeenBaseline } from '../lib/lastSeen'
import { useLiveQuotes } from '../lib/useLiveQuotes'
import { useOutlook } from '../lib/outlook'
import { usePullRefresh } from '../lib/usePullRefresh'
import { getBoardSlice, getTrial } from '../lib/apiViews'
import type { BoardBlob } from '../lib/apiViews'
import { splitBoardRows } from '../lib/boardTaxonomy'
import { NO_BOARD_YET, NO_SIZED_NO_ROUTE, NO_SIZED_TODAY } from '../lib/copy'
import { CallCard } from './parts/CallCard'
import { ChannelPicksStrip } from './parts/ChannelPicksStrip'
import { CountsRail } from './parts/CountsRail'
import { EventRadarStrip } from './parts/EventRadarStrip'
import { IntradayFlagsStrip } from './parts/IntradayFlagsStrip'
import { OpenCallsStrip } from './parts/OpenCallsStrip'
import { RefreshStrip } from './parts/RefreshStrip'
import { SessionLine } from './parts/SessionLine'
import { StaleBoardNote } from './parts/StaleBoardNote'
import { TodayHeadlines } from './parts/TodayHeadlines'
import { YesterdayStrip } from './parts/YesterdayStrip'
import { StrategyLabPanel } from './parts/StrategyLabPanel'
import { MarketPatterns } from './parts/MarketPatterns'
import { LearningPanel } from './parts/LearningPanel'
import { DecisionCockpit } from './parts/DecisionCockpit'
import { BrandMark } from '../components/BrandMark'
import { TrialPanel } from './parts/TrialPanel'
import { RecoveryShortlist } from './parts/RecoveryShortlist'
import '../styles/research.css'

const DESK_VIEWS = ['today', 'research', 'learning'] as const
type DeskView = typeof DESK_VIEWS[number]
const VIEW_LABELS: Record<DeskView, string> = { today: 'Ideas', research: 'Research', learning: 'Patterns' }

function useMobileDesk() {
  const read = () => typeof window !== 'undefined' && window.innerWidth <= 760
  const [mobile, setMobile] = useState(read)
  useEffect(() => {
    const update = () => setMobile(read())
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  return mobile
}

function MarketContext({ blob }: { blob: BoardBlob | null }) {
  const detail = blob?.worldTape?.detail?.trim()
  const tone = blob?.newsTone?.label
  return <section className="research-weather" aria-label="Market context">
    <div className="research-weather-title">
      <svg width="34" height="34" viewBox="0 0 34 34" fill="none" aria-hidden="true"><path d="M4 24h26M8 29h18M10 24a7 7 0 0 1 14 0M17 4v5M5 10l4 4M29 10l-4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
      <div><span className="research-eyebrow">Market overview</span><strong>Market context</strong></div>
    </div>
    <dl className="research-weather-readings">
      <div><dt>Global markets</dt><dd>{blob?.worldTape?.tone ?? 'Awaiting data'}</dd></div>
      <div><dt>News tone</dt><dd>{tone ?? 'Awaiting data'}</dd></div>
      <div><dt>Market conditions</dt><dd>{blob?.regime ?? 'Awaiting data'}</dd></div>
    </dl>
    {(detail || tone) && <p className="today-tape research-weather-note">{detail}{detail && tone ? ' · ' : ''}{tone && <>news tone: {tone}</>}</p>}
  </section>
}

export default function Ideas() {
  // One cached board slice owns the published calls, research and learning.
  const [newsOpen, setNewsOpen] = useState(false)
  const [view, setView] = useState<DeskView>(() => ['results', 'patterns', 'strategies'].includes(new URLSearchParams(window.location.search).get('view') ?? '') ? 'learning' : 'today')
  const mobile = useMobileDesk()
  const tabs = useRef<Partial<Record<DeskView, HTMLButtonElement | null>>>({})
  const { data, refreshing, refresh, error } = useSlice('board', getBoardSlice)
  const trial = useSlice('trial', getTrial)
  const { pull } = usePullRefresh(refresh)
  const blob = data?.board ?? null
  const rows = blob?.board ?? []
  const { sized, developing, watch, observations } = splitBoardRows(rows)
  // an idea the price had already overtaken is said to be gone, not left out in silence
  const withdrawn = (blob?.board ?? []).filter(p => p.staleReason)
  const clearedButUnsized = developing.length + watch.length + observations.length > 0
  const liveSyms = [...new Set([...sized, ...rows.filter(r => r.wildcard)].map(r => r.sym))]
  const liveQuotes = useLiveQuotes(liveSyms)
  const { data: outlook } = useOutlook(sized.map(r => r.sym))
  const seen = useSeenBaseline()
  const boardIsNew = isNewSince(blob?.generatedAt, seen?.boardGeneratedAt ?? null)
  useNoteSeen({ boardGeneratedAt: blob?.generatedAt ?? null })

  return (
    <div className="today research-desk">
      <RefreshStrip refreshing={refreshing} pull={pull} onRefresh={refresh} />
      {mobile && <div className="brief-appbar"><span className="brief-wordmark"><BrandMark /> StreetSignal</span><div>
        <Link href="/stocks" className="brief-icon-button" aria-label="Search stocks"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg></Link>
        <button type="button" className="brief-icon-button" aria-label="Refresh ideas" disabled={refreshing} onClick={refresh}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/></svg></button>
      </div></div>}
      <header className="research-hero">
        <div>
          <p className="research-eyebrow">{mobile ? new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/London' }).format(new Date()) : 'Updated every weekday morning'}</p>
          <div className="research-heading"><h1>Ideas on trial</h1>{boardIsNew && <span className="new-dot" aria-label="New board since your last visit" />}</div>
          <p className="research-deck">Each morning the app picks stocks it expects to rise or fall, then marks itself.</p>
          <SessionLine generatedAt={blob?.generatedAt} />
        </div>
        <nav className="research-jump" aria-label="Research desk sections">
          <a href="#published-calls">Ideas <span aria-hidden="true">↗</span></a>
          <a href="#opportunities">Research <span aria-hidden="true">↗</span></a>
          <a href="#historical-learning">Patterns <span aria-hidden="true">↗</span></a>
        </nav>
      </header>
      {mobile && <nav className="mobile-desk-tabs" role="tablist" aria-label="Idea views">
        {DESK_VIEWS.map(key => <button key={key} ref={el => { tabs.current[key] = el }} type="button" role="tab"
          id={`brief-tab-${key}`} aria-selected={view === key} aria-controls={`brief-panel-${key}`} tabIndex={view === key ? 0 : -1}
          onClick={() => setView(key)} onKeyDown={event => {
            const index = DESK_VIEWS.indexOf(key)
            const next = event.key === 'ArrowRight' ? DESK_VIEWS[(index + 1) % DESK_VIEWS.length]
              : event.key === 'ArrowLeft' ? DESK_VIEWS[(index + DESK_VIEWS.length - 1) % DESK_VIEWS.length]
                : event.key === 'Home' ? DESK_VIEWS[0] : event.key === 'End' ? DESK_VIEWS[DESK_VIEWS.length - 1] : null
            if (next) { event.preventDefault(); setView(next); tabs.current[next]?.focus() }
          }}>{VIEW_LABELS[key]}</button>)}
      </nav>}
      {!mobile && <><TrialPanel trial={trial.data} error={trial.error} refresh={trial.refresh} refreshing={trial.refreshing} /><MarketContext blob={blob} /><DecisionCockpit data={data} /></>}
      {error && <section className="card research-error" role="alert" aria-label="Board refresh failed">
        <p><strong>{blob ? 'The board could not refresh. Showing the saved board.' : "Today's board could not load."}</strong></p>
        <p>{error}</p>
        <button type="button" className="mini-btn" onClick={refresh} disabled={refreshing}>Retry board</button>
      </section>}
      <div id="brief-panel-today" role={mobile ? 'tabpanel' : undefined} aria-labelledby={mobile ? 'brief-tab-today' : undefined} hidden={mobile && view !== 'today'}>
      {mobile && <details className="mobile-market-details">
        <summary><span>Market backdrop</span><span className="mobile-market-tone">{blob?.worldTape?.tone ?? 'Awaiting data'}</span><span className="mobile-market-chevron" aria-hidden="true">⌄</span></summary>
        <MarketContext blob={blob} /><DecisionCockpit data={data} />
      </details>}
      {mobile && <TrialPanel trial={trial.data} error={trial.error} refresh={trial.refresh} refreshing={trial.refreshing} />}
      <section id="published-calls" className="research-section research-calls" aria-label="Published and active calls">
        <div className="research-section-head">
          <div><h2>Today’s ideas</h2></div>
          {blob && <span className="research-count num">{sized.length} {sized.length === 1 ? 'idea' : 'ideas'}</span>}
        </div>
        <StaleBoardNote date={blob?.date} />
        {error && blob === null ? null : data && blob === null ? <p className="research-empty">{NO_BOARD_YET}</p>
          : blob === null ? <div aria-label="Loading board"><div className="skeleton" style={{ height: 118, marginBottom: 10 }} /><div className="skeleton" style={{ height: 118 }} /></div>
          : sized.length === 0 ? <p className="research-empty">{clearedButUnsized ? NO_SIZED_NO_ROUTE : NO_SIZED_TODAY}</p>
          : <div className={`today-cards${mobile ? ' brief-call-list' : ''}`}>{sized.map(row => <CallCard key={row.id} row={row} quote={liveQuotes[row.sym]} compact={mobile} trial={trial.data} outlook={outlook?.rows[row.sym]} />)}</div>}
        {mobile && blob && sized.length === 0 && <button type="button" className="brief-research-link" onClick={() => setView('research')}>Explore research ideas <span aria-hidden="true">→</span><small>Price falls, short-term ideas and the reasons behind them</small></button>}
        {withdrawn.length > 0 && <ul className="ideas-off" aria-label="Taken off the list">{withdrawn.map(p => <li key={p.id}><Link href={`/stock/${p.sym}`}>{p.name ?? p.sym}</Link> was taken off the list. {p.staleReason}.</li>)}</ul>}
        <IntradayFlagsStrip blob={data?.intradayFlags ?? null} />
        {!!(data?.openTrace?.entries?.length || data?.openTrace?.closed?.length) && <details className="research-disclosure">
          <summary>Follow earlier calls <span>{data?.openTrace?.entries?.length ?? 0} open · {data?.openTrace?.closed?.length ?? 0} awaiting results</span></summary>
          <div className="research-disclosure-body"><OpenCallsStrip entries={data?.openTrace?.entries} closed={data?.openTrace?.closed} /></div>
        </details>}
        <CountsRail board={rows} />
        <RecoveryShortlist lab={data?.engineLab} onResearch={() => { setView('research'); if (!mobile) document.getElementById('opportunities')?.scrollIntoView({behavior:'smooth'}) }} />
      </section>
      {mobile && <nav className="mobile-brief-links" aria-label="Explore intelligence">
        <Link href="/intel#news"><span className="brief-explore-icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/></svg></span><span>News & events<small>What’s moving markets</small></span><span aria-hidden="true">↗</span></Link>
        <Link href="/more/street"><span className="brief-explore-icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="4"/><path d="m10 9 5 3-5 3z"/></svg></span><span>YouTube & social<small>Follow the evidence</small></span><span aria-hidden="true">↗</span></Link>
      </nav>}
      </div>
      <div id="brief-panel-research" role={mobile ? 'tabpanel' : undefined} aria-labelledby={mobile ? 'brief-tab-research' : undefined} hidden={mobile && view !== 'research'}>
      <Link href="/stocks?view=strategies" className="stocks-today-link"><span><strong>Choose a strategy</strong><small>Current stock matches, sectors and past results for each approach</small></span><span aria-hidden="true">→</span></Link>
      <div id="opportunities"><StrategyLabPanel lab={data?.engineLab} /></div>
      </div>
      <div id="brief-panel-learning" role={mobile ? 'tabpanel' : undefined} aria-labelledby={mobile ? 'brief-tab-learning' : undefined} hidden={mobile && view !== 'learning'}>
      <div id="historical-learning" className="research-section">
        <MarketPatterns snapshot={data?.engineLab?.learning?.marketPatterns} />
        <ContextTrialPanel audit={data?.engineLab?.learning?.contextTrial} />
        <details className="patterns-results" open={new URLSearchParams(window.location.search).get('view') === 'strategies' ? true : undefined}><summary>Strategy results and prediction record</summary>
        <LearningPanel learning={data?.engineLab?.learning} onResearch={mobile ? () => setView('research') : undefined} />
        <YesterdayStrip yesterday={data?.yesterday ?? null} />
        </details>
      </div>
      </div>
      {!mobile && <section className="research-section research-intelligence" aria-label="News and social intelligence">
        <div className="research-section-head"><div><p className="research-eyebrow">Wider context</p><h2>News & channel views</h2></div><span className="research-section-note">Read the sources behind each idea</span></div>
        <div className="research-notebook-grid">
          <details className="research-disclosure" onToggle={e => setNewsOpen(e.currentTarget.open)}><summary><span><strong>News & upcoming events</strong><small>Latest headlines and the earnings calendar</small></span><span className="research-disclosure-plus" aria-hidden="true">+</span></summary>
            <div className="research-disclosure-body">{newsOpen && <TodayHeadlines />}<EventRadarStrip radar={data?.eventRadar} /><Link className="research-text-link" href="/intel#news">Open the news desk →</Link></div>
          </details>
          <details className="research-disclosure"><summary><span><strong>What the channels are saying</strong><small>Video commentary alongside the engine’s own view</small></span><span className="research-disclosure-plus" aria-hidden="true">+</span></summary>
            <div className="research-disclosure-body"><ChannelPicksStrip picks={data?.channelPicks} board={rows} openCalls={data?.openTrace?.entries} />{!data?.channelPicks?.length && <p className="research-muted">No channel picks are available in this board snapshot.</p>}<Link className="research-text-link" href="/more/street">Open YouTube & social →</Link></div>
          </details>
        </div>
      </section>}
    </div>
  )
}
