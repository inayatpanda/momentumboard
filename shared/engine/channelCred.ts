import type { Candle } from '../types'
import { round1 } from './types'
import type { SocialOutcomeRecord } from './socialOutcomes'

// How often each channel's calls beat the market. The grades come from
// socialOutcomes.ts and the durable source ledger (creditChannels below);
// gradeChannelStances is the older grader, kept for archived reports.
// Subscription preferences never confer an accuracy prior.

export interface ChannelCredEntry {
  graded: number
  hits: number
  sumExcess: number
  recent: { key: string; at: number; sym: string; stance: string; hit: boolean }[]
}

export type ChannelCredState = Record<string, ChannelCredEntry>

export interface ExtractLike {
  url: string
  channel: string
  at: number
  tickers: { sym: string; stance: 'bull' | 'bear' | 'neutral' }[]
}

const PRIOR_WEIGHT = 8

export function credibilityOf(state: ChannelCredState, channel: string, _favourites: string[]): number {
  const prior = 0.5 // subscriptions are preferences, not evidence of accuracy
  const e = state[channel]
  if (!e) return prior
  return (e.hits + prior * PRIOR_WEIGHT) / (e.graded + PRIOR_WEIGHT)
}

const DAY = 86_400
const MIN_AGE = 14 * DAY // ≥10 trading sessions must have passed (calibrated horizon)
const MAX_AGE = 60 * DAY

export function gradeChannelStances(
  extracts: ExtractLike[],
  candlesBySym: Map<string, Candle[]>,
  spyCandles: Candle[],
  state: ChannelCredState,
  nowSec: number,
): { state: ChannelCredState; graded: number } {
  const seen = new Set<string>()
  for (const e of Object.values(state)) for (const r of e.recent) seen.add(r.key)

  let graded = 0
  for (const ex of extracts) {
    const age = nowSec - ex.at
    if (age < MIN_AGE || age > MAX_AGE) continue
    for (const t of ex.tickers) {
      if (t.stance === 'neutral') continue
      const key = `${ex.url}|${t.sym}`
      if (seen.has(key)) continue
      const candles = candlesBySym.get(t.sym)
      if (!candles) continue
      const entryIdx = candles.findIndex(c => c.t > ex.at) // first session after the video
      if (entryIdx === -1 || entryIdx + 10 >= candles.length) continue
      const spyIdx = spyCandles.findIndex(c => c.t > ex.at)
      if (spyIdx === -1 || spyIdx + 10 >= spyCandles.length) continue
      // grading measures the capturable move from the first tradeable print: base
      // at the OPEN of the first session after the video, not its close (a viewer
      // acts at the next session's open, not at a close they couldn't have filled)
      const base = candles[entryIdx].o
      const rawPct = ((candles[entryIdx + 10].c - base) / base) * 100
      const spyBase = spyCandles[spyIdx].o
      const spyPct = ((spyCandles[spyIdx + 10].c - spyBase) / spyBase) * 100
      const sign = t.stance === 'bear' ? -1 : 1
      const excess = round1(sign * (rawPct - spyPct))
      const hit = excess > 0

      const entry = state[ex.channel] ?? { graded: 0, hits: 0, sumExcess: 0, recent: [] }
      entry.graded++
      if (hit) entry.hits++
      entry.sumExcess = round1(entry.sumExcess + excess)
      entry.recent.push({ key, at: ex.at, sym: t.sym, stance: t.stance, hit })
      if (entry.recent.length > 200) entry.recent = entry.recent.slice(-200)
      state[ex.channel] = entry
      seen.add(key)
      graded++
    }
  }
  return { state, graded }
}

/** Add finished calls from the source ledger to each channel's running score.
 * This list stood still from 19 October: its old grader was retired and nothing
 * took over. A repeat of a call still running is not a second call, and a claim
 * already scored (the same video and name) is never scored twice. */
export function creditChannels(state: ChannelCredState, records: readonly SocialOutcomeRecord[]): { state: ChannelCredState; added: number } {
  const next: ChannelCredState = { ...state }
  const seen = new Set(Object.values(state).flatMap(e => (e?.recent ?? []).map(r => r.key)))
  let added = 0
  for (const r of records) {
    const key = `${r.sourceUrl}|${r.sym}`
    if (!r.app || r.id !== r.campaignId || seen.has(key)) continue
    const old = next[r.channel] ?? { graded: 0, hits: 0, sumExcess: 0, recent: [] }
    const hit = r.app.excessPct > 0
    next[r.channel] = {
      graded: old.graded + 1,
      hits: old.hits + Number(hit),
      sumExcess: round1(old.sumExcess + r.app.excessPct),
      recent: [...(old.recent ?? []), { key, at: r.availableAt, sym: r.sym, stance: r.stance, hit }].slice(-1000),
    }
    seen.add(key)
    added++
  }
  return { state: next, added }
}
