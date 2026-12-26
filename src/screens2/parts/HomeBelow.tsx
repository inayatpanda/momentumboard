// The lower half of Today, in its own file so the skyline never waits for it:
// how far things may move this month, the ideas on trial with their true record, this morning's report, the news.

import { useMemo } from 'react'
import { Link } from 'wouter'
import { getReportJson } from '../../lib/api'
import { getTrial, type getBoardSlice } from '../../lib/apiViews'
import { splitBoardRows } from '../../lib/boardTaxonomy'
import { readLead } from '../../lib/reportLead'
import { trialVerdict } from '../../lib/trial'
import { useSlice } from '../../lib/useSlice'
import { EventRadarStrip } from './EventRadarStrip'
import MonthAhead from './MonthAhead'
import { TodayHeadlines } from './TodayHeadlines'

export default function HomeBelow({ slice, nameOf }: { slice: Awaited<ReturnType<typeof getBoardSlice>> | null | undefined; nameOf: (symbol: string) => string }) {
  const { data: trial } = useSlice('trial', getTrial)
  const { data: report } = useSlice('reports', () => getReportJson())
  const lead = useMemo(() => (report ? readLead(report.html) : null), [report])
  const blob = slice?.board ?? null, sized = splitBoardRows(blob?.board ?? []).sized
  return (
    <>
      <MonthAhead nameOf={nameOf} light={blob?.regime} />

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
    </>
  )
}
