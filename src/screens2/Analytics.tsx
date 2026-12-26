import AnalyticsPanels from '../shell/AnalyticsPanels'

/** A routed home for the engine's evidence and learning surfaces. Keeping
 * analytics in normal navigation makes it reachable on phones, preserves
 * browser back/forward, and avoids covering the screen with a slide-over. */
export default function Analytics() {
  return (
    <section className="analytics2" aria-labelledby="analytics-title">
      <header className="analytics2-head">
        <h1 id="analytics-title">Analytics</h1>
        <p>How the market readings lean today, how each month has usually gone, what the engine has learned and what large funds hold.</p>
      </header>
      <AnalyticsPanels />
    </section>
  )
}
