// Panel 3 — How the kinds of idea have done. Two evidence views in one card:
//   (a) measured hit rates by direction and tape, against the honest grade bar;
//   (b) factor trust — how far each signal's live weight has moved from its base.
// Single blue hue for the bars (weight is not a market direction), with a faint
// tick marking where each factor STARTED so the drift is legible.

import { CalibrationPlot } from '../CalibrationPlot'
import type { EngineData } from '../../lib/api'

const FACTOR_NAME: Record<string, string> = { technical: 'Chart', momentum: 'Momentum', news: 'News tone', catalyst: 'Coming events', bandwidth: 'Price range', channels: 'YouTube channels', social: 'Social posts', insiders: 'Company insiders', sector: 'Sector', smartMoney: 'Large funds', seasonality: 'Time of year' }
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))

export function LearningPanel({ calibration, weights }: { calibration: EngineData['calibration']; weights: EngineData['weights'] }) {
  const current = weights?.current ?? {}
  const base = weights?.base ?? {}
  const entries = Object.entries(current).sort((a, b) => b[1] - a[1])
  const maxW = Math.max(...entries.map(([, v]) => Math.abs(v)), ...Object.values(base).map(v => Math.abs(v)), 0.0001)

  return (
    <section className="card quant-panel">
      <h3 className="section-title">How the kinds of idea have done</h3>

      {calibration ? (
        <CalibrationPlot buckets={calibration.buckets} seeded={calibration.seeded} referenceBase={calibration.referenceBase} />
      ) : (
        <p className="empty-line">Nothing marked yet.</p>
      )}

      <h3 className="section-title" style={{ marginTop: 16 }}>How much each signal counts</h3>
      {entries.length === 0 ? (
        <p className="empty-line">No weights yet.</p>
      ) : (
        <div className="quant-factors">
          {entries.map(([factor, v]) => {
            const w = clamp((v / maxW) * 100, 0, 100)
            const b = base[factor]
            const bPct = b == null ? null : clamp((b / maxW) * 100, 0, 100)
            return (
              <div key={factor} className="quant-frow">
                <div className="quant-frow-top">
                  <span className="quant-frow-label">{FACTOR_NAME[factor] ?? factor}</span>
                  <span className="quant-frow-val num">{v.toFixed(2)}</span>
                </div>
                <div className="quant-fbar">
                  <div className="quant-fbar-fill" style={{ width: `${w}%` }} />
                  {bPct != null && <span className="quant-fbar-tick" style={{ left: `${bPct}%` }} title={`base ${b!.toFixed(2)}`} />}
                </div>
              </div>
            )
          })}
        </div>
      )}
      <p className="empty-line quant-cap">The small mark is where each signal started. The bar is how much it counts now.</p>
    </section>
  )
}
