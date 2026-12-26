import '../../styles/decision-cockpit.css'
import type { BoardSlice } from '../../lib/apiViews'
import { shortDateWithWeekday } from '../../lib/format'
import { boardChangeLine, decisionCockpitRead, type FreshnessState } from '../../lib/decisionCockpit'

const FRESHNESS_LABEL: Record<FreshnessState, string> = {
  fresh: 'up to date', aging: 'from earlier today', stale: 'from an earlier day', running: 'being updated', failed: 'last update failed',
}

export function DecisionCockpit({ data }: { data: BoardSlice | null | undefined }) {
  if (!data) return null
  const read = decisionCockpitRead(data)
  const board = data.board
  if (!read || !board) return null
  const generated = new Date(board.generatedAt * 1000).toLocaleString('en-GB', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London',
  })
  const age = read.ageMinutes < 60 ? `${read.ageMinutes} minutes ago` : read.ageMinutes < 2880 ? `${Math.round(read.ageMinutes / 60)} hours ago` : `${Math.round(read.ageMinutes / 1440)} days ago`
  const status = read.freshness === 'fresh' ? 'good' : read.freshness === 'failed' || read.freshness === 'stale' ? 'bad' : 'warn'
  const directions = data.riskState?.directions
  const riskLine = directions
    ? `long R${directions.long.rung} (n=${directions.long.gradedAtRung}) · short R${directions.short.rung} (n=${directions.short.gradedAtRung})`
    : `combined R${data.riskState?.rung ?? '—'}`
  return (
    <section className="decision-cockpit" aria-label="Decision cockpit">
      <div className="decision-cockpit-head">
        <span><b>Today at a glance</b></span>
        <span className={`pill ${status}`}>{FRESHNESS_LABEL[read.freshness]}</span>
      </div>
      <div className="decision-cockpit-grid">
        <div className="decision-tile">
          <span className="sec-label">Ideas today</span>
          <strong>{read.sized}</strong>
          <small>{read.longs} expecting a rise · {read.shorts} expecting a fall</small>

        </div>
        <div className="decision-tile decision-tile-wide">
          <span className="sec-label">Changed since {read.priorDate ? shortDateWithWeekday(read.priorDate) : 'last time'}</span>
          <strong className="decision-change">{boardChangeLine(read)}</strong>
        </div>
        <div className="decision-tile">
          <span className="sec-label">Marked so far</span>
          <strong>{read.liveN ? String(read.liveN) : 'None yet'}</strong>
          <small>{read.liveHitRate == null ? 'No results yet' : `${Math.round(read.liveHitRate * 100)}% passed their test`}</small>
        </div>
      </div>
      <details className="company-detail"><summary>See the evidence: risk levels and accuracy</summary><p>{riskLine}</p><p>How far off the odds were (Brier score): {read.latestBrier == null ? 'Not available' : read.latestBrier.toFixed(3)}. Lower is better. Risk levels and success rates use the published prediction rules.</p></details>
      <div className="decision-provenance">
        <span>Written {generated} UK time · {age}</span>
        <span>From prices, charts, news, channels and past results</span>
      </div>
    </section>
  )
}
