// READ: everything to read and watch, one short look at each and a way in.
// The pages themselves (the report, News, YouTube & social, Research and the
// Calendar) are whole and unchanged behind these links.

import { useMemo } from 'react'
import { Link } from 'wouter'
import { getBulletins, getNewsDesk, getReportJson, getStreetWire } from '../lib/api'
import { decodeEntities, longDate, relativeStamp } from '../lib/format'
import { readLead } from '../lib/reportLead'
import { useSlice } from '../lib/useSlice'
import { DataStatus } from './parts/DataStatus'
import '../styles/home.css'
import '../styles/read.css'

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' } }
const KIND = { premarket: 'Before the US open', evening: 'Evening review' } as const

export default function Read() {
  const report = useSlice('reports', () => getReportJson())
  const bulletins = useSlice('bulletins:list', getBulletins)
  const news = useSlice('intel:news', getNewsDesk)
  const wire = useSlice('street:wire', getStreetWire)
  const lead = useMemo(() => (report.data ? readLead(report.data.html) : null), [report.data])
  const headlines = [...(news.data ?? [])].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, 5)
  const videos = [...(wire.data?.videos ?? [])].sort((a, b) => b.at - a.at).slice(0, 4)
  return (
    <div className="read">
      <h1>Read</h1>
      <section className="read-front" aria-label="The morning report">
        {report.data ? <Link href="/more/paper"><small>The morning report, {longDate(report.data.date)}</small><strong>{lead?.title ?? 'Today’s report'}</strong>{lead?.stand && <span>{lead.stand}</span>}</Link>
          : <DataStatus label="Report" error={report.error} refresh={report.refresh} refreshing={report.refreshing} />}
        {(bulletins.data ?? []).slice(0, 2).map(b => <Link key={b.date + b.kind} href={`/more/paper?edition=${b.kind}`} className="read-bulletin"><b>{KIND[b.kind]}</b><span>{longDate(b.date)}</span></Link>)}
      </section>
      <div className="home-grid read-grid">
        <section className="home-part">
          <h2>News</h2>
          {news.data ? <ul className="home-list">{headlines.map((n, i) => <li key={n.url + i}><a href={n.url} target="_blank" rel="noreferrer"><strong>{decodeEntities(n.title)}</strong><span>{n.source ?? host(n.url)}, {relativeStamp(n.at)}</span></a></li>)}</ul> : <DataStatus label="News" error={news.error} refresh={news.refresh} refreshing={news.refreshing} />}
          <Link href="/intel" className="home-more">All news, insiders, Congress and social</Link>
        </section>
        <section className="home-part">
          <h2>From your channels</h2>
          {wire.data ? <ul className="home-list">{videos.map(v => <li key={v.url}><a href={v.url} target="_blank" rel="noreferrer"><strong>{decodeEntities(v.title)}</strong><span>{v.channel}, {relativeStamp(v.at)}</span></a></li>)}</ul> : <DataStatus label="Videos" error={wire.error} refresh={wire.refresh} refreshing={wire.refreshing} />}
          <Link href="/more/street" className="home-more">Summaries, claims and results</Link>
        </section>
        <section className="home-part">
          <h2>Look further</h2>
          <ul className="home-list">
            <li><Link href="/more/research"><strong>Research</strong><span>Summaries, big market events and ideas that keep coming back</span></Link></li>
            <li><Link href="/more/calendar"><strong>Calendar</strong><span>Company results, and the report, ideas and notes of every past day</span></Link></li>
            <li><Link href="/more/paper"><strong>Past reports</strong><span>Every morning, pre-market and evening edition</span></Link></li>
          </ul>
        </section>
      </div>
    </div>
  )
}
