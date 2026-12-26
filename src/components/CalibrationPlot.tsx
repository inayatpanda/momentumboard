import '../styles/record.css'
interface Bucket {
  n: number
  hits: number
}

interface EvidenceRow {
  key: string
  side: 'long' | 'short'
  regime: string
  n: number
  hits: number
  rate: number
  low: number
  high: number
  lift: number
}

const pct = (value: number) => `${Math.round(value * 100)}%`
const points = (value: number) => { const n = Math.round(value * 100); return n === 0 ? 'the same as' : `${Math.abs(n)} ${Math.abs(n) === 1 ? 'point' : 'points'} ${n > 0 ? 'better than' : 'worse than'}` }
const MARKET_WORD: Record<string, string> = { green: 'rising market', amber: 'mixed market', red: 'falling market' }
const marketWord = (regime: string) => MARKET_WORD[regime.toLowerCase()] ?? `${regime} market`
const sideWord = (side: 'long' | 'short') => (side === 'long' ? 'Rise' : 'Fall')

function wilson(hits: number, n: number): [number, number] {
  if (n <= 0) return [0, 0]
  const z = 1.96
  const p = hits / n
  const denominator = 1 + (z * z) / n
  const centre = (p + (z * z) / (2 * n)) / denominator
  const margin = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denominator
  return [Math.max(0, centre - margin), Math.min(1, centre + margin)]
}

function statusFor(row: EvidenceRow, baseline: number) {
  if (row.n < 30) return { label: 'Too early to say', tone: 'early' }
  if (row.low > baseline) return { label: 'Better than ordinary', tone: 'good' }
  if (row.high < baseline) return { label: 'Worse than ordinary', tone: 'bad' }
  if (row.lift >= 0.02) return { label: 'Slightly better', tone: 'watch' }
  if (row.lift <= -0.02) return { label: 'Slightly worse', tone: 'bad' }
  return { label: 'No different', tone: 'neutral' }
}

function buildRows(buckets: Record<string, Bucket>, baseline: number): EvidenceRow[] {
  const groups = new Map<string, Omit<EvidenceRow, 'rate' | 'low' | 'high' | 'lift'>>()

  for (const [key, bucket] of Object.entries(buckets)) {
    if (!Number.isFinite(bucket.n) || !Number.isFinite(bucket.hits) || bucket.n <= 0) continue
    // Keys can be `side:regime:band` or `cohort:side:regime:band`. Parse from
    // the end, then pool conviction bands and cohorts into six readable setups.
    const parts = key.split(':')
    const side = parts.at(-3)
    const regime = parts.at(-2)
    if ((side !== 'long' && side !== 'short') || !regime) continue
    const groupKey = `${side}:${regime}`
    const current = groups.get(groupKey) ?? { key: groupKey, side, regime, n: 0, hits: 0 }
    current.n += bucket.n
    current.hits += bucket.hits
    groups.set(groupKey, current)
  }

  return [...groups.values()]
    .filter(group => group.n >= 5)
    .map(group => {
      const rate = group.hits / group.n
      const [low, high] = wilson(group.hits, group.n)
      return { ...group, rate, low, high, lift: rate - baseline }
    })
    .sort((a, b) => b.lift - a.lift || b.n - a.n)
}

export function CalibrationPlot({
  buckets,
  seeded,
  referenceBase,
}: {
  buckets: Record<string, Bucket>
  seeded?: boolean
  referenceBase?: number | null
}) {
  const totals = Object.values(buckets).reduce(
    (sum, bucket) => ({ n: sum.n + Math.max(0, bucket.n || 0), hits: sum.hits + Math.max(0, bucket.hits || 0) }),
    { n: 0, hits: 0 },
  )
  const pooled = totals.n > 0 ? totals.hits / totals.n : 0
  const hasMeasuredBase = referenceBase != null && Number.isFinite(referenceBase)
  const baseline = hasMeasuredBase ? referenceBase : pooled
  const rows = buildRows(buckets, baseline)
  const strongest = rows[0]
  const pooledLift = hasMeasuredBase ? pooled - baseline : null

  return (
    <div className="digest-section cal-evidence">
      <div className="cal-title-row">
        <h3 className="section-title" style={{ marginTop: 10 }}>
          Which ideas pass their test{seeded ? ', replaying two years' : ''}
        </h3>
        <span className="cal-method" title="95% Wilson interval; all conviction bands pooled within each direction and market regime">
          95% range
        </span>
      </div>

      {rows.length === 0 ? (
        <p className="empty-line">
          Not enough marked ideas yet. A kind of idea needs at least five results before it is shown.
        </p>
      ) : (
        <>
          <div className="cal-summary" aria-label="Calibration evidence summary">
            <div className="cal-summary-stat">
              <span className="cal-summary-label">The app’s ideas</span>
              <strong className="num">{pct(pooled)}</strong>
              <span>{totals.n.toLocaleString()} marked</span>
            </div>
            <div className="cal-summary-stat">
              <span className="cal-summary-label">An ordinary stock</span>
              <strong className="num">{hasMeasuredBase ? pct(baseline) : '—'}</strong>
              <span>{hasMeasuredBase && pooledLift != null ? `the app is ${points(pooledLift)} this` : 'not measured'}</span>
            </div>
            {strongest && (
              <div className="cal-summary-stat cal-summary-best">
                <span className="cal-summary-label">Best kind so far</span>
                <strong>{sideWord(strongest.side)}, {marketWord(strongest.regime)}</strong>
                <span>{pct(strongest.rate)} passed · {strongest.n.toLocaleString()} marked</span>
              </div>
            )}
          </div>

          <div className="cal-row-head" aria-hidden="true">
            <span>Kind of idea</span>
            <span>How often it passed</span>
            <span>Marked</span>
          </div>
          <div className="cal-rows">
            {rows.map(row => {
              const status = statusFor(row, baseline)
              return (
                <article className="cal-row" key={row.key}>
                  <div className="cal-setup">
                    <span className={`cal-side ${row.side}`}>{sideWord(row.side)}</span>
                    <div>
                      <strong>{marketWord(row.regime)}</strong>
                      <span>{status.label}</span>
                    </div>
                  </div>

                  <div className="cal-result">
                    <div className="cal-result-top">
                      <strong className="num">{pct(row.rate)} passed</strong>
                      <span className={`cal-lift ${status.tone}`}>{hasMeasuredBase ? `${points(row.lift)} ordinary` : 'no comparison'}</span>
                    </div>
                    <div className="cal-track" aria-label={`${pct(row.rate)} passed; likely range ${pct(row.low)} to ${pct(row.high)}`}>
                      <span className="cal-range" style={{ left: `${row.low * 100}%`, width: `${Math.max(1, (row.high - row.low) * 100)}%` }} />
                      <span className="cal-rate" style={{ left: `${row.rate * 100}%` }} />
                      {hasMeasuredBase && <span className="cal-base" style={{ left: `${baseline * 100}%` }} />}
                    </div>
                    <span className="cal-range-copy">likely range {pct(row.low)} to {pct(row.high)}</span>
                  </div>

                  <div className="cal-sample">
                    <strong className="num">{row.n.toLocaleString()}</strong>
                    <span>{row.n >= 100 ? 'plenty' : row.n >= 30 ? 'enough' : 'few'}</span>
                  </div>
                </article>
              )
            })}
          </div>

          <p className="empty-line cal-footnote">
            The line marks an ordinary stock, the dot is how often the ideas passed, and the shaded part is the likely range (95%).{seeded ? ' Most of this comes from replaying the past, which flatters any method. Results shows how the live ideas did.' : ''}
          </p>
        </>
      )}
    </div>
  )
}
