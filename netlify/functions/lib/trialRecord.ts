import type { Candle } from '../../../shared/types'
import type { Prediction } from '../../../shared/engine/types'
import { ENGINE_MODEL_VERSION, calibratedOutcomeOf } from '../../../shared/engine/calibration'
import { BOOK_START_GBP, type PaperBook, type PaperMonth } from './paperBook'
import type { AppStore } from './storeProvider'

// THE HONEST RECORD: how the ideas have really done, in one small object every
// reader may see. Published ideas only: not the test ideas the engine marks for
// itself, and not crypto, which is measured against nothing. Worked out once a
// day after the engine has marked what is due, and stored.
//
// WHAT "BEAT" MEANS, because the number hangs on it: the engine's own rule. The
// idea finished at least one point ahead of the S&P 500 fund without first
// closing beyond its loss limit. Merely ending ahead is a lower bar, and about
// one idea in seven falls between the two.

export const TRIAL_KEY = 'trial-record'
export const BEAT_MEANS = 'Finished at least 1 point ahead of the market without hitting its loss limit.'
export const BANDS = [[0, 35], [35, 45], [45, 55], [55, 100]] as const

export interface TrialRecord {
  asOf: string
  live: { graded: number; beat: number; avgExcessPct: number | null }
  bands: { lo: number; hi: number; n: number; beat: number }[]
  book: { startGBP: number; months: PaperMonth[]; current: PaperMonth | null; trades: number; wins: number; finishedMonths: number; losingMonths: number }
  spyMonths: { month: string; returnPct: number }[]
  /** what `beat` means, in the reader's words */
  beatMeans: string
  /** the first day counted in `bands`: when the present version of the engine
   * began. Null when the count was cut short and that day is not known. */
  bandsSince: string | null
  /** every idea of the present engine is in `bands`. A record without this was cut short. */
  whole?: true
}

const r1 = (n: number) => Math.round(n * 10) / 10
const r2 = (n: number) => Math.round(n * 100) / 100
const iso = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10)

/** Is this a published idea of the present engine that has been marked? */
const counts = (p: Prediction) => !p.shadow && p.cohort !== 'crypto' && !p.wildcard && p.modelVersion === ENGINE_MODEL_VERSION

export function bandsOf(rows: readonly Prediction[]): TrialRecord['bands'] {
  const bands = BANDS.map(([lo, hi]) => ({ lo, hi, n: 0, beat: 0 }))
  for (const p of rows) {
    const outcome = calibratedOutcomeOf(p)
    if (!outcome || !counts(p) || !Number.isFinite(p.probability)) continue
    const pct = p.probability * 100
    const band = bands.find(b => pct >= b.lo && (pct < b.hi || b.hi === 100))
    if (!band) continue
    band.n++
    if (outcome.hit) band.beat++
  }
  return bands
}

/** What the market fund did in each calendar month, last close to last close. */
export function marketMonths(spy: readonly Candle[], months: readonly string[]): TrialRecord['spyMonths'] {
  const lastClose = new Map<string, number>()
  for (const c of spy) if (c.c > 0) lastClose.set(iso(c.t).slice(0, 7), c.c)
  const all = [...lastClose.keys()].sort()
  return months.flatMap(month => {
    const before = all[all.indexOf(month) - 1]
    return before ? [{ month, returnPct: r2((lastClose.get(month)! / lastClose.get(before)! - 1) * 100) }] : []
  })
}

export function bookOf(months: readonly PaperMonth[], open: PaperBook | null): TrialRecord['book'] {
  const done = [...months].filter(m => m && m.month !== open?.month).sort((a, b) => a.month.localeCompare(b.month))
  const equity = open?.history?.at(-1)?.equity
  return {
    startGBP: open?.startGBP ?? BOOK_START_GBP,
    months: done,
    current: open && equity != null
      ? { month: open.month, startGBP: open.startGBP, endGBP: equity, returnPct: r2((equity / open.startGBP - 1) * 100), trades: open.closed.length, wins: open.closed.filter(t => t.plGBP > 0).length }
      : null,
    trades: done.reduce((s, m) => s + m.trades, 0),
    wins: done.reduce((s, m) => s + m.wins, 0),
    finishedMonths: done.length,
    losingMonths: done.filter(m => m.returnPct < 0).length,
  }
}

/** Work the record out. `maxDays` and `deadlineMs` bound a request made by a
 * reader; the daily job passes neither. Null when time ran out: a part of the
 * record must never be stored as the whole. */
export async function computeTrialRecord(store: AppStore, spy: readonly Candle[], nowSec: number, limits: { maxDays?: number; deadlineMs?: number } = {}): Promise<TrialRecord | null> {
  const [card, months, open, index] = await Promise.all([
    store.read<{ lifetime?: { live?: { graded?: number; hits?: number; sumExcess?: number } }; updatedAt?: number }>('engine-scorecard'),
    store.read<PaperMonth[]>('paper-months'),
    store.read<PaperBook>('paper-book'),
    store.read<string[]>('predictions-index'),
  ])
  // An idea is marked 21 sessions after it is made, so nothing newer than four weeks can count.
  const due = (index ?? []).filter(d => d <= iso(nowSec - 28 * 86_400)).reverse(), old = due.slice(0, limits.maxDays ?? 250)
  let whole = old.length === due.length
  const rows: Prediction[] = []
  let since: string | null = null
  for (let i = 0; i < old.length; i += 8) {
    if (limits.deadlineMs && Date.now() > limits.deadlineMs) return null
    const dates = old.slice(i, i + 8)
    const days = await Promise.all(dates.map(d => store.read<Prediction[]>(`predictions:${d}`)))
    const mine = days.map(d => (d ?? []).filter(counts))
    mine.forEach((d, j) => { if (d.length) since = dates[j] })
    rows.push(...mine.flat())
    // Newest first: once whole weeks carry only an older engine, everything before them does too.
    if (days.some(d => d?.length) && !mine.some(d => d.length)) { whole = true; break }
  }
  const live = card?.lifetime?.live
  const graded = live?.graded ?? 0
  const book = bookOf(Array.isArray(months) ? months : [], open)
  return {
    asOf: iso(card?.updatedAt ?? nowSec),
    live: { graded, beat: live?.hits ?? 0, avgExcessPct: graded ? r1((live?.sumExcess ?? 0) / graded) : null },
    bands: bandsOf(rows),
    book,
    spyMonths: marketMonths(spy, [...book.months.map(m => m.month), ...(book.current ? [book.current.month] : [])]),
    beatMeans: BEAT_MEANS,
    bandsSince: whole ? since : null,
    ...(whole ? { whole } : {}),
  }
}

/** The daily job: work it out and store it. */
export async function storeTrialRecord(store: AppStore, spy: readonly Candle[], nowSec: number): Promise<TrialRecord | null> {
  const record = await computeTrialRecord(store, spy, nowSec)
  if (record) await store.write(TRIAL_KEY, record)
  return record
}

/** For a reader: the stored record, or work it out once if there is none yet. */
export async function readTrialRecord(store: AppStore, spy: () => Promise<Candle[] | null>, nowSec: number): Promise<TrialRecord | null> {
  const stored = await store.read<TrialRecord>(TRIAL_KEY)
  if (stored?.live && stored.book && stored.whole) return stored
  // 36 days of ideas and a handful of other reads stay inside one request's allowance
  const record = await computeTrialRecord(store, (await spy().catch(() => null)) ?? [], nowSec, { maxDays: 36, deadlineMs: Date.now() + 8_000 })
  if (record?.whole && record.live.graded && record.spyMonths.length) await store.write(TRIAL_KEY, record).catch(() => {})
  return record
}

/** One plain sentence for the paper, or null while there is too little to say. */
export function recordSentence(t: Pick<TrialRecord, 'live'> | null | undefined): string | null {
  if (!t?.live || t.live.graded < 30) return null
  const n = (x: number) => x.toLocaleString('en-GB')
  return `Record so far: ${n(t.live.beat)} of ${n(t.live.graded)} ideas beat the market by at least 1 point without hitting their loss limit.`
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

/** THE PAPER'S OPENING LINE ON THE IDEAS, written here and never by the model.
 * On 59 of 64 weekdays the paper said "no conviction call today" while the app
 * listed several. This counts exactly what the app counts on its Ideas page
 * (src/lib/boardTaxonomy.ts: every row that is not watch-only), says whether one
 * of them leads, and gives the record beside it. */
export function ideasLine(
  list: { date?: string; board?: readonly { watchOnly?: boolean }[] } | null | undefined,
  todayISO: string,
  sinceISO: string,
  leads: boolean,
  record: Pick<TrialRecord, 'live'> | null | undefined,
): string {
  const fresh = !!list?.date && list.date >= sinceISO && Array.isArray(list.board)
  const n = fresh ? list!.board!.filter(p => !p.watchOnly).length : 0
  const when = !fresh || list!.date === todayISO ? 'on trial today' : `still on trial, from ${WEEKDAYS[new Date(`${list!.date}T12:00:00Z`).getUTCDay()]}'s list`
  const count = !fresh
    ? "Today's list of ideas was not ready when this report was made."
    : n === 0 ? `No ideas ${when}.` : `${n} ${n === 1 ? 'idea' : 'ideas'} ${when}.`
  const lead = leads || n === 0 ? '' : n === 1 ? 'It is not strong enough to lead.' : 'None is strong enough to lead.'
  return [count, lead, recordSentence(record)].filter(Boolean).join(' ')
}

const DAY_COUNT = /[,;]?\s*(?:(?:and\s+)?\b(?:today|this)\s+(?:marks|is)\s+)?(?:\b(?:on|at|for|to|with|marking|reaching|navigating|amid|through)\s+)?(?:(?:an?|the|our)\s+)?(?:(?:ongoing|prolonged|persistent|running|current)\s+)*\b(?:day\s+[\w-]+|[\w-]+\s+(?:straight\s+|consecutive\s+)?day)\s+(?:of|without)\s+(?:(?:our|the|a|an|any)\s+)?(?:(?:running|ongoing)\s+)*(?:(?:signal|conviction|call)\s+)?drought/gi

const AND_A_DROUGHT = /,?\s+and\s+(?:an?|the|our)\s+(?:(?:ongoing|prolonged|persistent|running|current)\s+)*(?:(?:signal|conviction|call)\s+)?drought/gi

/** Take out the running count of days without a lead idea. It told a reader
 * nothing, it was wrong (the app had ideas every one of those days), and the
 * writer copied it forward from each edition to the next. A sentence that only
 * said that goes; one that said something else keeps the rest. */
export function dropDayCount(text: string): string {
  if (!/drought/i.test(text)) return text
  return text
    .split(/(\n{2,})/)
    .map(part => /^\n+$/.test(part) ? part : (part.match(/[^.!?]+(?:[.!?](?!\s|$)[^.!?]*)*[.!?]*["”']?\s*/g) ?? [part])
      .map(sentence => {
        if (!/drought/i.test(sentence)) return sentence
        if (/^\s*["“]?(?:today|this)\s+(?:marks|is)\b/i.test(sentence)) return ''
        const kept = sentence.replace(DAY_COUNT, '').replace(AND_A_DROUGHT, '')
        // "Day 12 of our drought continues as oil rose" leaves only a tail
        const tail = /^\s*["“]?[a-z]/.test(kept) && !/^\s*["“]?[a-z]/.test(sentence)
        return tail || /drought/i.test(kept) ? '' : kept
      })
      .join('')
      .trim())
    .filter((part, i, all) => part && !(/^\n+$/.test(part) && (i === 0 || !all[i - 1])))
    .join('')
    .trim()
}
