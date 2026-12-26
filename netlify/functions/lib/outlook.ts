import type { AppStore } from './storeProvider'
import type { Candle } from '../../../shared/types'
import { isoDay } from '../../../shared/marketSessions'
import { completedSession } from '../../../shared/rvol'
import { exchangeFor, isCryptoSymbol } from '../../../shared/symbols'
import { earningsCalendarRows, upcomingEarnings } from './nasdaqEarnings'
import { OUTLOOK_VERSION, markBatch, marketOutlook, monthEnd, resultsDue, shareOutlook, usualResultsMove, type MarketOutlook, type OutlookBatch, type ResultsDay, type ShareOutlook } from '../../../shared/engine/outlook'

// THE MONTH AHEAD, stored. Twice on a weekday, after the engine's own work in
// the morning and after New York has closed, a job works out how far the S&P 500
// and each share the app follows may move, and every screen reads that one
// record. A share nobody followed then is worked out when somebody asks, from
// finished bars by the same sums.
//
// It also keeps score of itself: once a week the ranges are written down, and
// 21 sessions later they are marked against what happened.

export const OUTLOOK_KEY = 'outlook'
export const OUTLOOK_LOG_KEY = 'outlook-log'
const RESULTS_KEY = 'outlook-results-days'
const DAY = 86_400
/** A long weekend is four days. Two more cover a morning when the job fails. */
const KEEP = 6 * DAY
/** Shares worked out in one request. Each may cost four calls of the 50 allowed,
 * and reading its year of prices is most of the ten milliseconds allowed. */
const ROUND = 6
/** Prices are kept for a quarter of an hour, so one read just before the close
 * can still be about just after it. */
const SETTLE = 30 * 60

export interface StoredOutlook { version: string; generatedAt: number; market: MarketOutlook | null; rows: Record<string, ShareOutlook> }
interface HeldResults { at: number; days: ResultsDay[]; usual: number | null }
export interface OutlookLog { version: string; batches: OutlookBatch[] }

export interface OutlookView {
  market: MarketOutlook | null
  rows: Record<string, ShareOutlook>
  /** no range, and why: never tested on coins; under a year of prices; no recent price */
  none: Record<string, 'coin' | 'young' | 'quiet'>
  /** asked for but not ready, those not tried yet first: ask again for these */
  waiting: string[]
}

export interface OutlookTally { since: string | null; n: number; held: number; below: number; above: number; weeks: number; lost: number; next: string | null }

export interface OutlookDeps {
  candles: (sym: string) => Promise<Candle[] | null>
  /** several years of daily bars, for the last eight results days */
  history: (sym: string) => Promise<Candle[] | null>
  resultsDays: (sym: string) => Promise<ResultsDay[]>
}

/** Finished bars only: today's is left out until half an hour after its exchange closes. */
export function finished(sym: string, candles: readonly Candle[] | null | undefined, nowSec: number): Candle[] {
  const last = completedSession(exchangeFor(sym), nowSec - SETTLE)
  let n = candles?.length ?? 0
  while (n > 0 && isoDay(candles![n - 1].t) > last) n--
  return (candles ?? []).slice(0, n)
}

async function each<T>(items: readonly T[], width: number, work: (item: T) => Promise<void>): Promise<void> {
  for (let i = 0; i < items.length; i += width) await Promise.all(items.slice(i, i + width).map(work))
}

/** Everything the app follows: the reader's list, today's ideas and the shares the engine watches. */
export async function refreshOutlook(store: AppStore, candles: OutlookDeps['candles'], nowSec: number): Promise<string> {
  const [config, board, roster] = await Promise.all([store.read<{ watchlist?: { symbol: string }[] }>('config'), store.read<{ board?: { sym: string }[] }>('engine-board'), store.read<{ sym: string }[]>('engine-roster')])
  const out = await storeOutlook(store, liveOutlookDeps(candles), nowSec, [...(config?.watchlist ?? []).map(w => w.symbol), ...(board?.board ?? []).map(b => b.sym), ...(roster ?? []).map(r => r.sym)])
  return out ? `${Object.keys(out.rows).length} shares, S&P 500 ${out.market?.low} to ${out.market?.high} from the close on ${out.market?.asOf}` : 'no market prices, the last record stands'
}

/** The job. Null, with the last record left standing, when the market's own prices are missing. */
export async function storeOutlook(store: AppStore, deps: OutlookDeps, nowSec: number, symbols: readonly string[]): Promise<StoredOutlook | null> {
  const get = async (sym: string) => finished(sym, await deps.candles(sym).catch(() => null), nowSec)
  const [spy, fear, index] = await Promise.all(['SPY', '^VIX', '^GSPC'].map(get))
  const vix = fear.at(-1)?.c ?? 0
  if (!spy.length || !(vix > 0)) return null

  const held = (await store.read<Record<string, HeldResults>>(RESULTS_KEY)) ?? {}
  const results = Object.fromEntries(Object.entries(held).filter(([, r]) => nowSec - r.at < 30 * DAY))
  const tapes = new Map<string, Candle[]>(), rows: Record<string, ShareOutlook> = {}
  const before = await store.read<StoredOutlook>(OUTLOOK_KEY)
  // judged by the day of its own close: the record is renewed every run, so by that a share that has gone would never age
  const kept = (sym: string) => { const row = before?.version === OUTLOOK_VERSION ? before.rows[sym] : null; return row && nowSec - Date.parse(row.asOf) / 1000 < KEEP ? row : null }
  const calendar = upcomingEarnings(await earningsCalendarRows(store), isoDay(nowSec - 4 * DAY), 18)
  await each([...new Set(symbols.map(s => s.toUpperCase()))].filter(s => !isCryptoSymbol(s)), 6, async sym => {
    const candles = await get(sym)
    tapes.set(sym, candles)
    if (candles.length && exchangeFor(sym) === 'US') {
      const known = results[sym], age = known ? nowSec - known.at : Infinity
      // once a week, and every day while results are due, to see them arrive
      if (age > 7 * DAY || (age > 20 * 3600 && resultsDue(candles, known.days))) {
        try {
          const days = await deps.resultsDays(sym)
          const usual = days.length ? usualResultsMove(finished(sym, await deps.history(sym).catch(() => null), nowSec), days) ?? known?.usual ?? null : null
          results[sym] = { at: nowSec, days, usual }
        } catch { /* what was known last time still stands */ }
      }
    }
    // still to come, as far as the last price knows: a report after that day's close counts
    const asOf = candles.length ? isoDay(candles.at(-1)!.t) : '', coming = calendar.some(r => r.sym === sym && (r.date > asOf || (r.date === asOf && r.time === 'post')))
    // no prices this time: what was worked out last time stands for a few days, dated as it is
    const row = candles.length ? shareOutlook(sym, { candles, vix, spy, results: results[sym]?.days, usual: results[sym]?.usual, coming }) : kept(sym)
    if (row) rows[sym] = row
  })
  const out: StoredOutlook = { version: OUTLOOK_VERSION, generatedAt: nowSec, market: marketOutlook(index, vix), rows }
  if (!Object.keys(rows).length && !out.market) return null
  await Promise.all([store.write(OUTLOOK_KEY, out), store.write(RESULTS_KEY, results)])
  await keepScore(store, out, isoDay(spy.at(-1)!.t), async sym => tapes.get(sym) ?? get(sym))
  return out
}

/** Write the week's ranges down, and mark the ones whose month is over. A week
 * with a share still missing waits up to seven days for it. */
async function keepScore(store: AppStore, now: StoredOutlook, today: string, candlesOf: (sym: string) => Promise<Candle[]>): Promise<void> {
  const log = await store.read<OutlookLog>(OUTLOOK_LOG_KEY)
  // a new version of the sums starts a new record
  const batches = log?.version === OUTLOOK_VERSION ? log.batches : [], last = batches.at(-1)
  if (!last || Date.parse(today) - Date.parse(last.date) >= 7 * DAY * 1000) {
    const all = [...Object.values(now.rows), ...(now.market ? [{ sym: '^GSPC', ...now.market }] : [])]
    batches.push({ date: today, rows: all.map(r => [r.sym, r.asOf, r.price, r.low, r.high]) })
  }
  for (const batch of batches) {
    if (batch.marked || monthEnd(batch.date) > today) continue
    const tapes = new Map<string, Candle[]>()
    await each(batch.rows.map(r => r[0]), 6, async sym => void tapes.set(sym, await candlesOf(sym)))
    const marked = markBatch(batch, sym => tapes.get(sym), Date.parse(today) - Date.parse(monthEnd(batch.date)) >= 7 * DAY * 1000)
    if (marked) Object.assign(batch, { marked, rows: [] })
  }
  await store.write(OUTLOOK_LOG_KEY, { version: OUTLOOK_VERSION, batches: batches.slice(-150) })
}

/** What the daily job reads prices and results days with. The filings site
 * allows ten calls a second, so those are spaced out, and nothing waits longer
 * than ten seconds: the morning report comes after this. */
export function liveOutlookDeps(candles: OutlookDeps['candles']): OutlookDeps {
  const patient: typeof fetch = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(10_000) })
  let turn: Promise<unknown> = Promise.resolve()
  return {
    candles,
    history: async sym => (await (await import('./yahoo')).fetchYahooChart(sym, '5y', patient)).candles,
    resultsDays: async sym => {
      await (turn = turn.then(() => new Promise(done => setTimeout(done, 150))))
      return (await import('./secFilings')).fetchResultsDays(sym, patient)
    },
  }
}

/** For a reader: the stored record, and a few shares missing from it worked out now. */
export async function readOutlook(store: Pick<AppStore, 'read'>, symbols: readonly string[], nowSec: number): Promise<OutlookView> {
  const stored = await store.read<StoredOutlook>(OUTLOOK_KEY).catch(() => null)
  const good = stored?.version === OUTLOOK_VERSION && nowSec - stored.generatedAt < KEEP ? stored : null
  const view: OutlookView = { market: good?.market ?? null, rows: {}, none: {}, waiting: [] }, missing: string[] = []
  for (const sym of symbols) {
    if (isCryptoSymbol(sym)) view.none[sym] = 'coin'
    else if (good?.rows[sym]) view.rows[sym] = good.rows[sym]
    else missing.push(sym)
  }
  if (view.market && !missing.length) return view

  const { cachedCandles, warmMarketCache } = await import('./marketCache')
  const todo = missing.slice(0, ROUND), need = [...new Set(['SPY', '^VIX', ...(view.market ? [] : ['^GSPC']), ...todo])]
  const { candles } = await warmMarketCache(need)
  await Promise.all(need.filter(sym => !candles.has(sym)).map(async sym => { const found = await cachedCandles(sym); if (found) candles.set(sym, found) }))
  const get = (sym: string) => finished(sym, candles.get(sym), nowSec)
  const spy = get('SPY'), vix = get('^VIX').at(-1)?.c ?? 0
  view.market ??= marketOutlook(get('^GSPC'), vix)
  view.waiting.push(...missing.slice(ROUND))
  for (const sym of todo) {
    const bars = get(sym), row = vix > 0 && spy.length ? shareOutlook(sym, { candles: bars, vix, spy }) : null
    if (row) view.rows[sym] = row
    else if (!candles.has(sym) || !(vix > 0) || !spy.length) view.waiting.push(sym)
    else view.none[sym] = bars.length < 231 ? 'young' : 'quiet'
  }
  return view
}

/** The ranges' own record, added up. */
export async function readTally(store: Pick<AppStore, 'read'>): Promise<OutlookTally> {
  const log = await store.read<OutlookLog>(OUTLOOK_LOG_KEY)
  const tally: OutlookTally = { since: null, n: 0, held: 0, below: 0, above: 0, weeks: 0, lost: 0, next: null }
  if (log?.version !== OUTLOOK_VERSION) return tally
  tally.since = log.batches[0]?.date ?? null
  for (const { date, marked } of log.batches) {
    if (!marked) { tally.next ??= monthEnd(date); continue }
    tally.weeks++
    for (const key of ['n', 'held', 'below', 'above', 'lost'] as const) tally[key] += marked[key]
  }
  return tally
}
