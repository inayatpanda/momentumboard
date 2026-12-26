// LedgerDayCards (plan Task 20) — the ledger's receipts, grouped by day, each
// prediction as a card. Replaces the legacy 11-column sideways table with the
// SAME row-kind law CallCard/PastCalls already use: a letter grade is a read
// on evidence only a sized, live row ever cleared (rowKind/unsizedReason,
// src/lib/boardTaxonomy.ts). A ledger row adds ONE more way to be unsized that
// the board never carries — `shadow` (never a live size, Stage 3's suppressed
// hypothesis) — so the grade pill is gated on both the shared law AND !shadow,
// and shadow gets its own honest pill exactly like PastCalls.tsx.

import { useState } from 'react'
import { Link } from 'wouter'
import type { LedgerDay, JourneyCall } from '../../lib/apiViews'
import { rowKind, unsizedReason } from '../../lib/boardTaxonomy'
import { WILDCARD_LABEL, WILDCARD_WARNING } from '../../../shared/engine/voice'
import { longDate } from '../../lib/format'
import { CohortPill } from './CohortMarks'
// The outcome pill is SHARED with PastCalls (crypto-v2 wave, finding 2): both
// surfaces held a private copy hard-coding `10d … vs SPY`, which is false twice
// over on a cohort row — wrong basis (absolute, nothing subtracted) and wrong
// clock (14 / 29 crypto bars, weekends included). One component, one law.
import { OutcomePill } from './OutcomePill'

function LedgerCard({ c }: { c: JourneyCall }) {
  // the ledger never carries near misses (they never enter it — apiViews.ts's
  // LedgerPrediction doc comment), so `nearMiss` is always false here; the
  // shared law still reads watchOnly/observation off the wire directly.
  const kind = rowKind({ watchOnly: c.watchOnly, nearMiss: false, observation: c.observation })
  const sized = kind === 'sized-live' && !c.shadow && !c.belowBase
  const pm = c.postMortem?.sentence ?? c.postMortem?.detail ?? null
  return (
    <div className="card rec-ledger-card">
      <div className="rec-ledger-top">
        <Link href={`/stock/${c.sym}`} className="rec-ledger-sym pressable">
          {c.sym}
        </Link>
        <span className={`pill ${c.side}`}>{c.side === 'long' ? 'Expected a rise' : 'Expected a fall'}</span>
        <CohortPill cohort={c.cohort} />
        {sized && (
          <span className="pill accent" aria-label={`Grade ${c.grade}`}>
            {c.grade}
          </span>
        )}
        {c.shadow && <span className="pill">test idea</span>}
        {c.observation && <span className="pill">watched only</span>}
      </div>
      {c.thesis && <p className="rec-ledger-thesis">{c.thesis}</p>}
      <div className="rec-ledger-out">
        {c.outcome10 && <OutcomePill lens={10} o={c.outcome10} cohort={c.cohort} />}
        {c.outcome21 && <OutcomePill lens={21} o={c.outcome21} cohort={c.cohort} />}
        {!c.outcome10 && !c.outcome21 && <span className="cc-reason">Not marked yet.</span>}
      </div>
      {/* the reason line: only the shapes the shared law names one for — a
          sized (and non-shadow) row carries its grade instead and gets none */}
      {!sized && kind !== 'sized-live' && <p className="cc-reason">{unsizedReason(kind, c.belowBase)}</p>}
      {c.wildcard && (
        <div className="cc-wildcard">
          <span className="pill">{WILDCARD_LABEL}</span>
          <span>{WILDCARD_WARNING}</span>
        </div>
      )}
      {pm && <p className="rec-ledger-pm">{pm}</p>}
    </div>
  )
}

/** RENDER PAGINATION, not data pagination (visibility wave, 2026-08-17). The
 * thirty-day window is already in hand — Record fetches it in one slice and
 * three other panes roll the same rows — so nothing here refetches anything.
 * What it stops doing is PAINTING all thirty days at once: the live desk
 * measured a 35,518px ledger, which is not a page a reader scrolls, it is a
 * page a reader leaves. */
export const LEDGER_FIRST_DAYS = 5
export const LEDGER_MORE_DAYS = 14

/** Matured means the row has an outcome to show. An unmatured row's whole
 * content is "Not yet matured — no graded outcome", and on a fresh window
 * those outnumber the graded ones and sit at the TOP (newest first), so the
 * receipts a track record exists to show began below a screen of placeholders. */
const matured = (c: JourneyCall) => Boolean(c.outcome10 || c.outcome21)

/** One day's still-open calls, folded to a single disclosure line. Closed by
 * default; the names are one tap away, and the count is on the summary so
 * nothing is hidden, only stacked. */
function AwaitingMaturity({ calls }: { calls: JourneyCall[] }) {
  if (calls.length === 0) return null
  return (
    <details className="rec-ledger-awaiting">
      <summary className="cc-reason">
        <span className="num">{calls.length}</span> {calls.length === 1 ? 'idea' : 'ideas'} not marked yet
      </summary>
      {calls.map(c => (
        <LedgerCard key={c.id} c={c} />
      ))}
    </details>
  )
}

/** Grouped by day, newest first (the server already returns newest-first —
 * `viewLedger`'s `dates.reverse()` — so this trusts that order rather than
 * re-sorting, exactly as PastCalls trusts its own server order elsewhere). */
export function LedgerDayCards({ days }: { days: LedgerDay[] }) {
  const [visible, setVisible] = useState(LEDGER_FIRST_DAYS)
  if (days.length === 0) {
    return <p className="cc-reason">No predictions on the ledger yet. The receipts arrive once the engine has run and graded.</p>
  }
  const remaining = days.length - visible
  const step = Math.min(LEDGER_MORE_DAYS, remaining)
  return (
    <>
      {days.slice(0, visible).map(d => {
        const graded = d.predictions.filter(matured)
        const open = d.predictions.filter(c => !matured(c))
        return (
          <div className="rec-ledger-day" key={d.date}>
            <p className="sec-label">{longDate(d.date)}</p>
            {graded.map(c => (
              <LedgerCard key={c.id} c={c} />
            ))}
            <AwaitingMaturity calls={open} />
          </div>
        )
      })}
      {remaining > 0 && (
        <button type="button" className="stx-showmore" onClick={() => setVisible(v => v + LEDGER_MORE_DAYS)}>
          Load {step} more {step === 1 ? 'day' : 'days'}
        </button>
      )}
    </>
  )
}
