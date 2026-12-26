import { Link } from 'wouter'
import { DataStatus } from './DataStatus'
import type { TrialRecord } from '../../lib/apiViews'
import { allMonths, monthName, shortMonth, trialVerdict } from '../../lib/trial'
import { longDate } from '../../lib/format'
import '../../styles/trial.css'

/** Each month of the pretend account as a bar up or down from the start of
 * that month. Losing months are drawn exactly like winning ones. */
function MonthBars({ trial }: { trial: TrialRecord }) {
  const months = allMonths(trial), market = new Map(trial.spyMonths.map(m => [m.month, m.returnPct]))
  const seen = months.flatMap(m => [m.returnPct, market.get(m.month) ?? 0])
  const up = Math.max(0, ...seen), down = Math.max(0, ...seen.map(n => -n)), all = up + down || 1
  const zero = (up / all) * 100
  if (!months.length) return null
  return (
    <figure className="trial-months">
      <figcaption>The pretend £10,000 account, month by month.{market.size > 0 && <span className="trial-key"> The line marks the US market.</span>}</figcaption>
      <ol>
        {months.map(m => <li key={m.month}>
          <span className="trial-bar" aria-hidden="true"><u style={{ top: `${zero}%` }} /><i className={m.returnPct < 0 ? 'down' : 'up'} style={{ height: `${(Math.abs(m.returnPct) / all) * 100}%`, ...(m.returnPct < 0 ? { top: `${zero}%` } : { bottom: `${100 - zero}%` }) }} />{market.has(m.month) && <s style={{ top: `${zero - (market.get(m.month)! / all) * 100}%` }} />}</span>
          <b className="num">{m.returnPct < 0 ? '−' : '+'}{Math.abs(m.returnPct).toFixed(1)}%</b>
          <span aria-label={monthName(m.month)}>{shortMonth(m.month)}{m.open ? ' so far' : ''}</span>
          {market.has(m.month) && <span className="sr-only">, US market {market.get(m.month)!.toFixed(1)}%</span>}
        </li>)}
      </ol>
    </figure>
  )
}

/** Stated odds beside what really happened, for every band with enough ideas. */
function OddsTable({ trial }: { trial: TrialRecord }) {
  const bands = trial.bands.filter(b => b.n > 0)
  if (!bands.length) return null
  return (
    <div className="trial-odds">
      <h3>What the app’s odds have been worth</h3>
      <table>
        <thead><tr><th>The app said</th><th>It happened</th><th>Ideas marked</th></tr></thead>
        <tbody>{bands.map(b => <tr key={b.lo}>
          <td className="num">{b.lo <= 0 ? `Under ${b.hi}` : b.hi >= 100 ? `${b.lo} or more` : `${b.lo} to ${b.hi - 1}`} in 100</td>
          <td className="num">{b.n < 30 ? 'Too few to say' : `${Math.round((b.beat / b.n) * 100)} in 100`}</td>
          <td className="num">{b.n}</td>
        </tr>)}</tbody>
      </table>
      {trial.bandsSince && <p className="trial-since">Counted since {longDate(trial.bandsSince)}, when this version of the engine began.</p>}
    </div>
  )
}

/** THE TRIAL. Do the ideas work? Answered first, from marked results only. */
export function TrialPanel({ trial, error, refresh, refreshing, full = false, ordinary }: {
  trial: TrialRecord | null | undefined; error?: string | null; refresh: () => void; refreshing: boolean
  /** Results shows the odds table too; Ideas links to it. */
  full?: boolean
  /** How often any stock at all passes the same test, as a share. */
  ordinary?: number | null
}) {
  if (!trial) return <><DataStatus label="Trial record" error={error ?? null} refresh={refresh} refreshing={refreshing} />{!full && <Link href="/record" className="home-more">See every result</Link>}</>
  const verdict = trialVerdict(trial)
  return (
    <section className={full ? 'trial trial-full' : 'trial'} aria-label="Trial record">
      <div className="trial-say">
        <h2>{full ? 'Do the ideas work?' : 'How the trial is going'}</h2>
        <p className="trial-verdict">{verdict.title}.</p>
        <p>{verdict.text}</p>
        {trial.live.avgExcessPct != null && trial.live.graded >= 30 && <p>On average an idea finished {Math.abs(trial.live.avgExcessPct).toFixed(1)}% {trial.live.avgExcessPct < 0 ? 'behind' : 'ahead of'} the market. Treat every idea as a test, not as something to follow.</p>}
        {ordinary != null && trial.live.graded >= 30 && <p>That is {Math.round((trial.live.beat / trial.live.graded) * 100)} in 100. An ordinary stock passes the same test about {Math.round(ordinary * 100)} times in 100.</p>}
        {!full && <Link href="/record" className="home-more">See every result</Link>}
      </div>
      <MonthBars trial={trial} />
      {full && <OddsTable trial={trial} />}
    </section>
  )
}
