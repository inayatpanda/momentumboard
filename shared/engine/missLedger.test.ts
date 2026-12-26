import { describe, expect, it, vi } from 'vitest'
import type { Candle } from '../types'
import { CALIBRATED_HORIZON_SESSIONS, gradePrediction } from './calibration'
import { MODERATE_GATES } from './catalyst'
import type { FunnelTrace, FunnelTraceRow } from './funnelTrace'
import type { GateCode } from './types'
import {
  MISS_EXAMPLES_PER_GATE,
  MISS_EXCESS_MIN,
  MISS_FETCH_BUDGET,
  MISS_HORIZON,
  MISS_LEDGER_DAYS_MAX,
  DOUBLE_BOOKED_GATES,
  MISS_SKIP_GATES,
  accrueCausalOutcome,
  accrueMissDay,
  accrueMissEvent,
  accrueUnchecked,
  emptyMissLedger,
  gateAttribution,
  maturedTraceDate,
  missCandidates,
  regretDisabled,
  missCheckable,
  missExcess,
  missLedgerExamples,
  missLedgerSummary,
  normaliseMissLedger,
  recordMissDay,
} from './missLedger'

const T0 = Date.parse('2026-01-05') / 1000
const DAY = 86_400
const dateOf = (i: number) => new Date((T0 + i * DAY) * 1000).toISOString().slice(0, 10)

/** A tape whose OPEN and CLOSE differ, so a mirrored entry basis (the entry
 * session's OPEN, never the prior close) is provable rather than assumed. */
const tape = (closeAt: (i: number) => number, openAt: (i: number) => number, n = 60): Candle[] =>
  Array.from({ length: n }, (_, i) => {
    const c = closeAt(i)
    const o = openAt(i)
    return { t: T0 + i * DAY, o, h: Math.max(o, c) * 1.01, l: Math.min(o, c) * 0.99, c, v: 1_000_000 }
  })

const flat = tape(
  () => 100,
  () => 100,
)
/** +2.3% a session from bar 30 on: over MISS_HORIZON sessions from bar 30's open
 * this is a long the engine refused. Opens 3% under the prior close, so
 * close-based and open-based bases disagree loudly. */
const runner = tape(
  i => (i < 30 ? 100 : 100 * 1.023 ** (i - 30)),
  i => (i < 30 ? 100 : 0.97 * 100 * 1.023 ** (i - 30)),
)
const faller = tape(
  i => (i < 30 ? 100 : 100 * 0.977 ** (i - 30)),
  i => (i < 30 ? 100 : 1.03 * 100 * 0.977 ** (i - 30)),
)
/** Drifts less than the miss bar in either direction: neither cost nor saved. */
const quiet = tape(
  i => (i < 30 ? 100 : 100 + (i - 30) * 0.2),
  i => (i < 30 ? 100 : 100 + (i - 30) * 0.2),
)

const ENTRY = dateOf(30)

const traceOf = (rows: Record<string, FunnelTraceRow>, over: Partial<FunnelTrace> = {}): FunnelTrace => ({
  date: ENTRY,
  gates: MODERATE_GATES,
  rows,
  counts: { notCandidate: 0 },
  nearMisses: [],
  emptySides: {},
  ...over,
})

const io = (map: Record<string, Candle[] | null>, free: string[] = []) => {
  const fetched: string[] = []
  return {
    fetched,
    isFree: (sym: string) => free.includes(sym),
    candles: async (sym: string) => {
      if (!free.includes(sym)) fetched.push(sym)
      return map[sym] ?? null
    },
  }
}

describe('missExcess — the entry basis, mirrored', () => {
  it('is byte-identical to gradePrediction on the SAME fixture, on BOTH sides', () => {
    const mine = missExcess(runner, flat, ENTRY)!
    expect(mine).not.toBeNull()
    // A miss has no stop, so the comparison rows are given stops that CANNOT
    // trigger: what is being pinned is the entry basis and the excess arithmetic,
    // not the stop walk (the ledger's excess is stopless by construction).
    const long = gradePrediction({ date: ENTRY, side: 'long', priceAtPrediction: 100, stop: 0 }, runner, flat, MISS_HORIZON)!
    const short = gradePrediction({ date: ENTRY, side: 'short', priceAtPrediction: 100, stop: Number.MAX_VALUE }, runner, flat, MISS_HORIZON)!
    expect(long.stopped).toBe(false)
    expect(short.stopped).toBe(false)
    expect(mine.long).toBe(long.excessPct)
    expect(mine.short).toBe(short.excessPct)
    // …and the same on a tape that fell, so the sign is pinned in both directions
    const down = missExcess(faller, flat, ENTRY)!
    expect(down.long).toBe(gradePrediction({ date: ENTRY, side: 'long', priceAtPrediction: 100, stop: 0 }, faller, flat, MISS_HORIZON)!.excessPct)
    expect(down.short).toBe(
      gradePrediction({ date: ENTRY, side: 'short', priceAtPrediction: 100, stop: Number.MAX_VALUE }, faller, flat, MISS_HORIZON)!.excessPct,
    )
  })

  it('uses the entry session OPEN, not the prior close', () => {
    // the exit bar is ENTRY + MISS_HORIZON, read off the constant rather than
    // written out — the horizon moved 10 → 21 with CALIB_DEF_VERSION v4 and a
    // hardcoded exit index is how this stops testing what it claims to.
    const base = runner[30].o
    const raw = ((runner[30 + MISS_HORIZON].c - base) / base) * 100
    expect(missExcess(runner, flat, ENTRY)!.long).toBe(Math.round(raw * 10) / 10)
    // the prior-close basis would have produced a materially different number
    const wrong = ((runner[30 + MISS_HORIZON].c - runner[29].c) / runner[29].c) * 100
    expect(Math.round(wrong * 10) / 10).not.toBe(missExcess(runner, flat, ENTRY)!.long)
  })

  it('returns null when the horizon has not matured, when the date is off the tape, or when SPY is short', () => {
    expect(missExcess(runner, flat, dateOf(55))).toBeNull() // 55 + MISS_HORIZON >= 60
    expect(missExcess(runner, flat, dateOf(400))).toBeNull()
    expect(missExcess(runner, flat.slice(0, 32), ENTRY)).toBeNull()
    expect(missExcess(runner, flat, 'not-a-date')).toBeNull()
    expect(missExcess([], flat, ENTRY)).toBeNull()
  })

  it('the miss bar is +5pp — deliberately five times the hit bar', () => {
    expect(MISS_EXCESS_MIN).toBe(5)
    // …and the horizon is the CALIBRATED one, which moved 10 → 21 sessions with
    // CALIB_DEF_VERSION v4 (owner ruling 2026-09-22). Regret and a hit must be
    // measured over the same window or `cost` vs `saved` compares two different
    // questions, so this is pinned to the shared constant and to its value.
    expect(MISS_HORIZON).toBe(21)
    expect(MISS_HORIZON).toBe(CALIBRATED_HORIZON_SESSIONS)
    // the fetch budget bounds ONE day's fetches and is a property of the funnel's
    // width, not of the horizon — unmoved, deliberately.
    expect(MISS_FETCH_BUDGET).toBe(40)
  })
})

describe('the adjudication — which rows are even miss candidates', () => {
  it('never checks a SIZED call, a shadow, or a shadow the cap dropped', () => {
    for (const g of ['called-full', 'called-half', 'called-shadow', 'route-blocked', 'shadow-capped'] as GateCode[]) {
      expect(missCheckable(g)).toBe(false)
      expect(MISS_SKIP_GATES.has(g)).toBe(true)
    }
  })

  it('DOES check the three unsized published codes — the reader saw the row and could not act on it', () => {
    for (const g of ['called-watch', 'called-below-base', 'called-observation'] as GateCode[]) expect(missCheckable(g)).toBe(true)
  })

  it('never checks a CONTAINED crypto row — SPY is not the market it trades in (stage 1c phase A)', () => {
    expect(missCheckable('crypto-contained')).toBe(false)
    expect(MISS_SKIP_GATES.has('crypto-contained')).toBe(true)
    // …and the belt under that brace: a crypto name in the trace under ANY code —
    // a row written before the guard shipped — is refused by the SYMBOL too.
    const cands = missCandidates(
      traceOf({
        'BTC-USD:long': { gate: 'dead-zone-core', side: 'long' },
        'ETH-USD': { gate: 'trimmed' },
        'BT-A.L:long': { gate: 'dead-zone-core', side: 'long' }, // a venue suffix is not a coin
        'AAA:long': { gate: 'dead-zone-core', side: 'long' },
      }),
    )
    expect(cands.map(c => c.sym).sort()).toEqual(['AAA', 'BT-A.L'])
  })

  it('checks every ordinary refusal', () => {
    for (const g of ['trimmed', 'no-candles', 'no-data', 'dead-zone-core', 'dead-zone-context', 'evidence-fail', 'dip-refused', 'diversity', 'slot-cut'] as GateCode[])
      expect(missCheckable(g)).toBe(true)
  })

  it('orders sided rows by near-miss conviction first, then the bare rows', () => {
    const trace = traceOf(
      {
        AAA: { gate: 'trimmed' },
        'BBB:long': { gate: 'dead-zone-core', side: 'long' },
        'CCC:short': { gate: 'evidence-fail', side: 'short' },
        'DDD:long': { gate: 'slot-cut', side: 'long' },
        'EEE:long': { gate: 'called-full', side: 'long' },
      },
      {
        nearMisses: [
          { sym: 'CCC', core: -61, capUsdM: null, lastClose: 1, atrNow: 1, capacityPct: null, stage: null, factors: {} as never },
          { sym: 'BBB', core: 22, capUsdM: null, lastClose: 1, atrNow: 1, capacityPct: null, stage: null, factors: {} as never },
        ],
      },
    )
    expect(missCandidates(trace).map(c => c.key)).toEqual(['CCC:short', 'BBB:long', 'DDD:long', 'AAA'])
  })
})

describe('accrual — the side the engine leaned to, and no other', () => {
  it('charges a sided LONG row that ran, and a sided SHORT row that fell, to the row’s own gate', async () => {
    const ledger = emptyMissLedger()
    const trace = traceOf({
      'RUN:long': { gate: 'dead-zone-core', side: 'long' },
      'FALL:short': { gate: 'evidence-fail', side: 'short' },
    })
    await accrueMissDay(ledger, trace, flat, io({ RUN: runner, FALL: faller }))
    expect(ledger.gates['dead-zone-core']!.cost).toBe(1)
    expect(ledger.gates['dead-zone-core']!.costExcessSum).toBeGreaterThan(MISS_EXCESS_MIN)
    expect(ledger.gates['evidence-fail']!.cost).toBe(1)
    // …and neither gate was charged the other's row
    expect(ledger.gates['dead-zone-core']!.saved).toBe(0)
    expect(ledger.gates['evidence-fail']!.saved).toBe(0)
    expect(ledger.days[ENTRY]).toEqual({ checked: 2, unchecked: 0, misses: 2, sided: true })
  })

  it('a sided LONG row that fell is a SAVE for the gate that blocked it', async () => {
    const ledger = emptyMissLedger()
    await accrueMissDay(ledger, traceOf({ 'FALL:long': { gate: 'entry-chase', side: 'long' } }), flat, io({ FALL: faller }))
    const g = ledger.gates['entry-chase']!
    expect(g.cost).toBe(0)
    expect(g.saved).toBe(1)
    expect(g.savedExcessSum).toBeLessThan(-MISS_EXCESS_MIN)
    expect(ledger.days[ENTRY]).toEqual({ checked: 1, unchecked: 0, misses: 0, sided: true })
  })

  it('a BARE row is on neither ledger: no side was ever intended', async () => {
    const ledger = emptyMissLedger()
    const t = io({ RUN: runner })
    await accrueMissDay(ledger, traceOf({ RUN: { gate: 'trimmed' } }), flat, t)
    expect(ledger.gates.trimmed).toBeUndefined()
    expect(t.fetched).toEqual([]) // and nothing is spent on it
    expect(ledger.days[ENTRY]).toEqual({ checked: 0, unchecked: 0, misses: 0, sided: true })
  })

  it('a row that drifted inside the ±5pp bar is neither', async () => {
    const ledger = emptyMissLedger()
    await accrueMissDay(ledger, traceOf({ 'QUIET:long': { gate: 'trimmed', side: 'long' } }), flat, io({ QUIET: quiet }))
    expect(ledger.gates.trimmed).toBeUndefined()
    expect(ledger.days[ENTRY]).toEqual({ checked: 1, unchecked: 0, misses: 0, sided: true })
  })

  it('never even looks at a called-full row, and does look at a called-watch one', async () => {
    const ledger = emptyMissLedger()
    const t = io({ RUN: runner, WATCH: runner })
    await accrueMissDay(
      ledger,
      traceOf({ 'RUN:long': { gate: 'called-full', side: 'long' }, 'WATCH:long': { gate: 'called-watch', side: 'long' } }),
      flat,
      t,
    )
    expect(t.fetched).toEqual(['WATCH'])
    expect(ledger.gates['called-full']).toBeUndefined()
    expect(ledger.gates['called-watch']!.cost).toBe(1)
  })
})

describe('the budget — truncation is COUNTED, never silent', () => {
  it('spends nothing on names already in today’s cache, caps the fetches, and books the remainder as unchecked', async () => {
    const rows: Record<string, FunnelTraceRow> = { 'FREE:long': { gate: 'trimmed', side: 'long' } }
    const map: Record<string, Candle[] | null> = { FREE: runner }
    for (let i = 0; i < 6; i++) {
      rows[`P${i}:long`] = { gate: 'dead-zone-core', side: 'long' }
      map[`P${i}`] = runner
    }
    const ledger = emptyMissLedger()
    const t = io(map, ['FREE'])
    await accrueMissDay(ledger, traceOf(rows), flat, t, 2)
    expect(t.fetched).toHaveLength(2)
    // 2 paid + 1 free evaluated; the other 4 sided rows are UNCHECKED, on the record
    expect(ledger.days[ENTRY]).toEqual({ checked: 3, unchecked: 4, misses: 3, sided: true })
    expect(ledger.gates['dead-zone-core']!.cost).toBe(2)
  })

  it('a fetch that fails or a tape too short to mature is unchecked, not a silent zero', async () => {
    const ledger = emptyMissLedger()
    await accrueMissDay(
      ledger,
      traceOf({ 'GONE:long': { gate: 'no-candles', side: 'long' }, 'SHORTTAPE:long': { gate: 'trimmed', side: 'long' } }),
      flat,
      io({ GONE: null, SHORTTAPE: runner.slice(0, 35) }),
    )
    expect(ledger.days[ENTRY]).toEqual({ checked: 0, unchecked: 2, misses: 0, sided: true })
    // …and the gate itself carries the unpriced count: a gate that was never
    // measured must never read downstream as a gate that cost nothing
    expect(ledger.gates['no-candles']!).toMatchObject({ cost: 0, saved: 0, unchecked: 1 })
    expect(ledger.gates['trimmed']!).toMatchObject({ cost: 0, saved: 0, unchecked: 1 })
  })

  it("budget truncation charges each starved row's gate, and the rank-0 tiebreak rotates by date", async () => {
    const rows: Record<string, { gate: 'trimmed'; side: 'long' }> = {}
    for (let i = 0; i < 45; i++) rows[`SYM${String(i).padStart(2, '0')}:long`] = { gate: 'trimmed', side: 'long' }
    const l1 = emptyMissLedger()
    await accrueMissDay(l1, traceOf(rows), flat, io(Object.fromEntries(Object.keys(rows).map(k => [k.split(':')[0], runner]))))
    expect(l1.gates['trimmed']!.unchecked).toBe(5) // 45 rows, budget 40
    // …and the rank-0 tiebreak ROTATES: a different trace date orders the same
    // rows differently, so the starved tail is not the same names every day
    const t2 = traceOf(rows)
    ;(t2 as { date: string }).date = '2026-07-21'
    const order1 = missCandidates(traceOf(rows)).map(c => c.key)
    const order2 = missCandidates(t2).map(c => c.key)
    expect(order1).not.toEqual(order2)
    expect([...order1].sort()).toEqual([...order2].sort()) // same population, different spend order
  })

  it('a candles() that throws is unchecked, and never takes the day down with it', async () => {
    const ledger = emptyMissLedger()
    await accrueMissDay(ledger, traceOf({ 'BOOM:long': { gate: 'trimmed', side: 'long' } }), flat, {
      isFree: () => false,
      candles: async () => {
        throw new Error('upstream 502')
      },
    })
    expect(ledger.days[ENTRY]).toEqual({ checked: 0, unchecked: 1, misses: 0, sided: true })
  })
})

describe('the tombstone', () => {
  it('a disabled trace day is skipped ENTIRELY — no day entry, no counters, nothing', async () => {
    const ledger = emptyMissLedger()
    const t = io({ RUN: runner })
    await accrueMissDay(ledger, traceOf({ RUN: { gate: 'trimmed' } }, { disabled: true }), flat, t)
    expect(ledger).toEqual(emptyMissLedger())
    expect(ledger.days[ENTRY]).toBeUndefined()
    expect(t.fetched).toEqual([])
  })
})

describe('bounds', () => {
  it('keeps ten examples per gate, newest winning', () => {
    const ledger = emptyMissLedger()
    for (let i = 0; i < MISS_EXAMPLES_PER_GATE + 4; i++)
      accrueMissEvent(ledger, { date: dateOf(i), sym: `S${i}`, side: 'long', excessPct: 9, gate: 'trimmed' })
    const g = ledger.gates.trimmed!
    expect(g.cost).toBe(14)
    expect(g.examples).toHaveLength(MISS_EXAMPLES_PER_GATE)
    expect(g.examples[0].sym).toBe('S4')
    expect(g.examples[MISS_EXAMPLES_PER_GATE - 1].sym).toBe('S13')
  })

  it('keeps sixty days, newest winning', () => {
    const ledger = emptyMissLedger()
    for (let i = 0; i < MISS_LEDGER_DAYS_MAX + 5; i++) recordMissDay(ledger, dateOf(i), { checked: i, unchecked: 0, misses: 0 })
    const days = Object.keys(ledger.days).sort()
    expect(days).toHaveLength(MISS_LEDGER_DAYS_MAX)
    expect(days[0]).toBe(dateOf(5))
    expect(days[MISS_LEDGER_DAYS_MAX - 1]).toBe(dateOf(MISS_LEDGER_DAYS_MAX + 4))
  })

  it('normalises a missing or malformed blob into an empty ledger rather than throwing', () => {
    expect(normaliseMissLedger(null)).toEqual(emptyMissLedger())
    expect(normaliseMissLedger('nonsense')).toEqual(emptyMissLedger())
    expect(normaliseMissLedger({ gates: null, days: 7 })).toEqual(emptyMissLedger())
    const live = { gates: { trimmed: { cost: 1, costExcessSum: 9, saved: 0, savedExcessSum: 0, examples: [] } }, days: { x: { checked: 1, unchecked: 0, misses: 1 } } }
    expect(normaliseMissLedger(live)).toEqual(live)
  })
})

describe('maturedTraceDate — SESSIONS back, never calendar days', () => {
  it('picks the newest trace date with a full calibrated horizon of SPY after it', () => {
    const index = [dateOf(30), dateOf(34), dateOf(37), dateOf(38), dateOf(52)]
    // flat has 60 bars: idx + MISS_HORIZON (21) < 60 ⇒ idx ≤ 38
    expect(maturedTraceDate(index, flat)).toBe(dateOf(38))
  })

  it('returns null when nothing has matured, and ignores junk dates', () => {
    expect(maturedTraceDate([dateOf(55), dateOf(58)], flat)).toBeNull()
    expect(maturedTraceDate([], flat)).toBeNull()
    expect(maturedTraceDate(['', 'yesterday', dateOf(20)], flat)).toBe(dateOf(20))
  })

  it('is unmoved by a GAP in the index — an outage day shifts positions, sessions do not', () => {
    expect(maturedTraceDate([dateOf(10), dateOf(38)], flat)).toBe(dateOf(38))
    expect(maturedTraceDate([dateOf(38), dateOf(10)], flat)).toBe(dateOf(38))
  })
})

describe('missLedgerSummary — the bounded read every surface prints', () => {
  const ledgerWith = () => {
    const l = emptyMissLedger()
    // dead-zone-core: three costs, one big; expected-move: one cost, two saves
    for (const excess of [6, 8, 22]) accrueMissEvent(l, { date: ENTRY, sym: 'A', side: 'long', excessPct: excess, gate: 'dead-zone-core' })
    accrueMissEvent(l, { date: ENTRY, sym: 'B', side: 'long', excessPct: 7, gate: 'expected-move' })
    for (const excess of [-9, -11]) accrueMissEvent(l, { date: ENTRY, sym: 'C', side: 'short', excessPct: excess, gate: 'expected-move' })
    accrueUnchecked(l, 'dead-zone-core')
    accrueUnchecked(l, 'diversity')
    recordMissDay(l, ENTRY, { checked: 12, unchecked: 2, misses: 4, sided: true })
    recordMissDay(l, dateOf(31), { checked: 8, unchecked: 1, misses: 1, sided: true })
    return l
  }

  it('totals the day window, ranks the gates by cost and carries the average of what each refused', () => {
    const s = missLedgerSummary(ledgerWith())!
    expect(s).toMatchObject({ days: 2, checked: 20, unchecked: 3, misses: 5 })
    expect(s.topGates[0]).toEqual({ gate: 'dead-zone-core', cost: 3, avgCostExcessPct: 12, saved: 0, unchecked: 1 })
    expect(s.topGates[1]).toEqual({ gate: 'expected-move', cost: 1, avgCostExcessPct: 7, saved: 2, unchecked: 0 })
    // a gate that has only ever been UNCHECKED still appears — it is the one the
    // ledger knows least about, and hiding it is how it would read as costless
    expect(s.topGates[2]).toEqual({ gate: 'diversity', cost: 0, avgCostExcessPct: null, saved: 0, unchecked: 1 })
    expect(s.topGates).toHaveLength(3)
  })

  it('the caveat is not optional: it names the unpriced population and the stopless bound', () => {
    const s = missLedgerSummary(ledgerWith())!
    expect(s.note).toContain('3 of 23 refusals went unpriced')
    expect(s.note).toMatch(/unmeasured gate is not a costless one/)
    expect(s.note).toMatch(/stopless upper bounds/)
  })

  it('is null on a ledger nothing has ever been written to — a surface must not announce a confident zero', () => {
    expect(missLedgerSummary(null)).toBeNull()
    expect(missLedgerSummary(emptyMissLedger())).toBeNull()
    expect(missLedgerSummary('nonsense')).toBeNull()
  })

  it('survives a half-written blob and honours topN', () => {
    const l = emptyMissLedger()
    l.gates['trimmed'] = { cost: 2 } as unknown as (typeof l.gates)['trimmed']
    recordMissDay(l, ENTRY, {} as unknown as { checked: number; unchecked: number; misses: number })
    const s = missLedgerSummary(l, 1)!
    expect(s.topGates).toEqual([{ gate: 'trimmed', cost: 2, avgCostExcessPct: 0, saved: 0, unchecked: 0 }])
    expect(s).toMatchObject({ days: 1, checked: 0, unchecked: 0, misses: 0 })
  })
})

describe('gateAttribution — the only population allowed to move a gate', () => {
  it('counts SIDED rows and refuses the bare ones — a mirror pair is not two outcomes', async () => {
    const ledger = emptyMissLedger()
    await accrueMissDay(
      ledger,
      traceOf({ 'RUN:long': { gate: 'dead-zone-core', side: 'long' }, RUN2: { gate: 'dead-zone-core' } }),
      flat,
      io({ RUN: runner, RUN2: runner }),
    )
    expect(ledger.gates['dead-zone-core']).toMatchObject({ cost: 1, saved: 0 })
    // …and the eligibility read has the same one
    const a = gateAttribution(ledger).find(x => x.gate === 'dead-zone-core')!
    expect(a).toMatchObject({ cost: 1, saved: 0, n: 1, doubleBooked: false })
  })

  it('marks the three double-booked gates — and their evidence counts in NEITHER direction', () => {
    const l = emptyMissLedger()
    for (let i = 0; i < 40; i++) accrueMissEvent(l, { date: ENTRY, sym: 'A', side: 'long', excessPct: 9, gate: 'called-watch' })
    const a = gateAttribution(l).find(x => x.gate === 'called-watch')!
    // the counts are REPORTED — the double-booking is visible, not hidden…
    expect(a).toMatchObject({ cost: 40, saved: 0, n: 40, doubleBooked: true })
    // …and the summary line says so to every surface that prints it
    expect(missLedgerSummary(l)!.topGates[0]).toMatchObject({ gate: 'called-watch', doubleBooked: true })
    // an ordinary gate carries no marker at all (the line's shape is a pin
    // elsewhere in this file)
    accrueMissEvent(l, { date: ENTRY, sym: 'B', side: 'long', excessPct: 9, gate: 'dead-zone-core' })
    expect(missLedgerSummary(l)!.topGates.find(g => g.gate === 'dead-zone-core')!.doubleBooked).toBeUndefined()
  })

  it('legacy counters are not retro-fitted: a blob written before the sided sub-counts reads as no evidence', () => {
    const l = emptyMissLedger()
    l.gates['dead-zone-core'] = { cost: 190, costExcessSum: 1000, saved: 12, savedExcessSum: -60, unchecked: 5, examples: [] }
    const a = gateAttribution(l).find(x => x.gate === 'dead-zone-core')!
    expect(a).toMatchObject({ cost: 0, saved: 0, n: 0, unchecked: 5 })
  })

  it('unchecked is never evidence either way', () => {
    const l = emptyMissLedger()
    for (let i = 0; i < 50; i++) accrueUnchecked(l, 'dead-zone-core')
    const a = gateAttribution(l).find(x => x.gate === 'dead-zone-core')!
    expect(a).toMatchObject({ cost: 0, saved: 0, n: 0, unchecked: 50 })
  })

  it('is empty on a ledger nothing has ever been written to', () => {
    expect(gateAttribution(null)).toEqual([])
    expect(gateAttribution('nonsense')).toEqual([])
  })
})

describe('the trace’s own conviction — the miss-priority proxy', () => {
  it('ranks by the row’s stored core, so a name the near-miss list dropped is still ranked', () => {
    const trace: FunnelTrace = {
      date: ENTRY,
      gates: MODERATE_GATES,
      rows: {
        'LOW:long': { gate: 'dead-zone-core', side: 'long', core: 8 },
        'HIGH:short': { gate: 'dead-zone-core', side: 'short', core: -41 },
        'MID:long': { gate: 'dead-zone-core', side: 'long' },
      },
      counts: { notCandidate: 0 },
      // the near-miss list knows only MID: an earnings print or a missing level
      // keeps the other two out of it, and before `core` rode the row they
      // ranked 0 and starved
      nearMisses: [{ sym: 'MID', core: 20 } as unknown as FunnelTrace['nearMisses'][0]],
      emptySides: {},
    }
    expect(missCandidates(trace).map(c => c.sym)).toEqual(['HIGH', 'MID', 'LOW'])
  })
})

describe('regretDisabled — the parity seam', () => {
  it('is OFF by default and reads only the exact opt-in string', () => {
    // The default is what production runs, so it is pinned first: nothing has to
    // be set for the engine to measure its own regret.
    expect(regretDisabled()).toBe(false)
    for (const v of ['off', 'OFF', 'false', '0', '1', 'on', '', 'offf']) {
      vi.stubEnv('REGRET', v)
      try {
        expect(`${v}:${regretDisabled()}`).toBe(`${v}:${v === 'off'}`)
      } finally {
        vi.unstubAllEnvs()
      }
    }
  })
})

// THE CAUSAL COLUMN (Stage 3d) — the one thing in this ledger that is not an
// upper bound. Everything else here measures what a REFUSED name went on to do
// with no position and no stop; this measures what happened to a reader who was
// actually in it, at a quarter of the rung, with the stop the engine published.
describe('accrueCausalOutcome — a graded wildcard charged to the gate it overrode', () => {
  const ev = (over: Partial<Parameters<typeof accrueCausalOutcome>[1]> = {}) => ({
    date: '2026-08-14',
    sym: 'ACME',
    side: 'long' as const,
    excessPct: 6.2,
    gate: 'dead-zone-core' as GateCode,
    hit: true,
    ...over,
  })

  it('a win books a sided COST — the gate refused a trade that then paid, with a stop', () => {
    const l = emptyMissLedger()
    accrueCausalOutcome(l, ev())
    const g = l.gates['dead-zone-core']!
    expect(g.causal).toMatchObject({ n: 1, hits: 1 })
    expect(g.sidedCost).toBe(1)
    expect(g.sidedSaved ?? 0).toBe(0)
  })

  it('a loss books a sided SAVE — both directions, or the slot could only ever argue one way', () => {
    const l = emptyMissLedger()
    accrueCausalOutcome(l, ev({ hit: false, excessPct: -4.1 }))
    const g = l.gates['dead-zone-core']!
    expect(g.causal).toMatchObject({ n: 1, hits: 0 })
    expect(g.sidedSaved).toBe(1)
    expect(g.sidedCost ?? 0).toBe(0)
  })

  it('leaves the STOPLESS columns alone — two measurements, taken two different ways', () => {
    const l = emptyMissLedger()
    // a stopless miss first, so the columns start non-empty and a leak would show
    accrueMissEvent(l, { date: '2026-08-01', sym: 'OTHER', side: 'long', excessPct: 9, gate: 'dead-zone-core' })
    const before = { cost: l.gates['dead-zone-core']!.cost, sum: l.gates['dead-zone-core']!.costExcessSum, saved: l.gates['dead-zone-core']!.saved }
    accrueCausalOutcome(l, ev())
    const g = l.gates['dead-zone-core']!
    expect(g.cost).toBe(before.cost)
    expect(g.costExcessSum).toBe(before.sum)
    expect(g.saved).toBe(before.saved)
    // …and the consequence, stated rather than hidden: the sided count may now
    // exceed the stopless one, which IS the causal column showing through
    expect(g.sidedCost).toBe(2)
  })

  it('TAGS every example, and bounds them exactly as the miss examples are bounded', () => {
    const l = emptyMissLedger()
    for (let i = 0; i < MISS_EXAMPLES_PER_GATE + 3; i++) accrueCausalOutcome(l, ev({ sym: `W${i}` }))
    const g = l.gates['dead-zone-core']!
    expect(g.causal!.n).toBe(MISS_EXAMPLES_PER_GATE + 3) // the COUNT is the accounting
    expect(g.causal!.examples).toHaveLength(MISS_EXAMPLES_PER_GATE) // …the tail is for a human
    expect(g.causal!.examples.every(x => x.wildcard === true)).toBe(true)
    expect(g.causal!.examples.at(-1)!.sym).toBe(`W${MISS_EXAMPLES_PER_GATE + 2}`) // newest wins
  })

  it('mints a gate the ledger has never heard of — the slot can be the first thing to charge one', () => {
    const l = emptyMissLedger()
    accrueCausalOutcome(l, ev({ gate: 'entry-chase' }))
    expect(l.gates['entry-chase']!.causal).toMatchObject({ n: 1, hits: 1 })
    expect(l.gates['entry-chase']!.unchecked).toBe(0)
  })

  it('reaches gateAttribution — so a causal outcome argues on the day it grades, with no maturation lag', () => {
    const l = emptyMissLedger()
    accrueCausalOutcome(l, ev())
    accrueCausalOutcome(l, ev({ hit: false, excessPct: -7 }))
    const a = gateAttribution(l).find(x => x.gate === 'dead-zone-core')!
    expect(a).toMatchObject({ cost: 1, saved: 1, n: 2 })
  })

  it('a wildcard can never be charged to a DOUBLE-BOOKED gate — those are publications, and the lane refuses them', () => {
    // Not an assertion about this function, which will book anywhere it is told,
    // but about the pair of sets that make it impossible upstream: every
    // double-booked gate is a `called-*` code, and every `called-*` code is
    // ineligible for selection (wildcardLane.ts builds its exclusion from
    // PUBLISHED_GATES).
    for (const g of DOUBLE_BOOKED_GATES) expect(g.startsWith('called-')).toBe(true)
  })

  it('the summary carries the causal pair only when there is one — a gate no experiment touched says nothing', () => {
    const l = emptyMissLedger()
    accrueMissEvent(l, { date: '2026-08-01', sym: 'OTHER', side: 'long', excessPct: 9, gate: 'expected-move' })
    expect(missLedgerSummary(l, 5)!.topGates.find(g => g.gate === 'expected-move')!.causal).toBeUndefined()
    accrueCausalOutcome(l, ev({ gate: 'expected-move' }))
    accrueCausalOutcome(l, ev({ gate: 'expected-move', hit: false, excessPct: -8 }))
    expect(missLedgerSummary(l, 5)!.topGates.find(g => g.gate === 'expected-move')!.causal).toEqual({ n: 2, hits: 1 })
  })
})

describe('MISS_SKIP_GATES — the wildcard is not miss-checkable', () => {
  it('refuses to charge a stopless copy of the fortnight it already measured for real', () => {
    expect(missCheckable('called-wildcard')).toBe(false)
    expect(MISS_SKIP_GATES.has('called-wildcard')).toBe(true)
  })
})

describe('the stored ledger, from before rows without a side were left out', () => {
  // cut down from the record of 24 December 2026
  const pair = (sym: string, x: number) => [{ date: '2026-11-23', sym, side: 'long', excessPct: x, gate: 'trimmed', bare: true }, { date: '2026-11-23', sym, side: 'short', excessPct: -x, gate: 'trimmed', bare: true }]
  const stored = () => ({
    gates: {
      trimmed: { cost: 2073, costExcessSum: 41466.4, saved: 2073, savedExcessSum: -41466.4, unchecked: 10737, examples: [...pair('PATH', -22.3), ...pair('SNDK', -12.8)] },
      'slot-cut': { cost: 143, costExcessSum: 2247.6, saved: 304, savedExcessSum: -5363.8, unchecked: 218, sidedCost: 143, sidedSaved: 304, examples: [{ date: '2026-11-19', sym: 'CPRI', side: 'long', excessPct: -24.9, gate: 'slot-cut' }] },
    },
    days: { '2026-11-20': { checked: 130, unchecked: 200, misses: 1100 }, '2026-11-23': { checked: 123, unchecked: 172, misses: 53 } },
  })
  it('no longer shows one stock on one day as both a rise missed and a fall avoided', () => {
    const r = missLedgerExamples(stored())!
    expect(r.topGates[0]).toMatchObject({ gate: 'slot-cut', cost: 143, saved: 304 })
    expect(r.topGates.find(g => g.gate === 'trimmed')).toMatchObject({ cost: 0, saved: 0, unchecked: 10737, examples: [] })
    expect(r.misses).toBe(143) // not 1,153: the days still hold the pairs, the gates no longer do
  })
  it('leaves the counts that steer the engine exactly as they were', () => {
    expect(gateAttribution(stored()).find(g => g.gate === 'slot-cut')).toMatchObject({ cost: 143, saved: 304 })
    expect(gateAttribution(stored()).find(g => g.gate === 'trimmed')).toMatchObject({ cost: 0, saved: 0 })
  })
  it('stays clean once the next day is added', async () => {
    const ledger = normaliseMissLedger(stored())
    await accrueMissDay(ledger, traceOf({ 'RUN:long': { gate: 'trimmed', side: 'long' }, OTHER: { gate: 'trimmed' } }), flat, io({ RUN: runner, OTHER: runner }))
    expect(normaliseMissLedger(ledger).gates.trimmed).toMatchObject({ cost: 1, saved: 0, sidedCost: 1 })
  })
})
