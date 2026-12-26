import { OUTLOOK_SESSIONS, touchChance, touchWords, type MarketOutlook, type ShareOutlook } from '../../shared/engine/outlook'
import { isoDay, isTradingDay } from '../../shared/marketSessions'
import { exchangeFor } from '../../shared/symbols'
import type { Candle } from '../../shared/types'
import { apiGet } from './api'
import { useSlice } from './useSlice'

// The month ahead, for the screens. Kept out of apiViews.ts so that nothing
// here is part of the first load.

export interface OutlookSlice {
  market: MarketOutlook | null
  rows: Record<string, ShareOutlook>
  none: Record<string, 'coin' | 'young' | 'quiet'>
  waiting: string[]
}
export interface OutlookTally { since: string | null; n: number; held: number; below: number; above: number; weeks: number; lost: number; next: string | null }

const NOTHING: OutlookSlice = { market: null, rows: {}, none: {}, waiting: [] }
const ask = (symbols: readonly string[]) => apiGet<OutlookSlice>(`/api/engine?view=outlook&symbols=${encodeURIComponent(symbols.join(','))}`)
export const getOutlookTally = () => apiGet<OutlookTally>('/api/engine?view=outlook-record')

/** The whole list, or as much of it as there are prices for. The server takes a
 * hundred names and works out a few unfamiliar ones at a time. It says which are
 * left, untried ones first, so those are asked for until three answers running
 * bring nothing new. */
export async function getOutlook(symbols: readonly string[]): Promise<OutlookSlice> {
  let all: OutlookSlice = { ...NOTHING, waiting: [...symbols] }
  for (let empty = 0, first = true; all.waiting.length && empty < 3; first = false) {
    const names = all.waiting.slice(0, 100)
    // after the first, a failed answer costs one more try and not the ranges that have arrived
    const more = await ask(names).catch((e: unknown): OutlookSlice => { if (first) throw e; return { ...NOTHING, waiting: names } })
    const waiting = [...all.waiting.slice(100), ...more.waiting]
    empty = waiting.length < all.waiting.length ? 0 : empty + 1
    all = { market: all.market ?? more.market, rows: { ...all.rows, ...more.rows }, none: { ...all.none, ...more.none }, waiting }
  }
  return all
}

export const useOutlook = (symbols: readonly string[]) =>
  useSlice(`outlook:${symbols.join(',')}`, () => getOutlook(symbols))

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const plainDay = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`
export const plainDate = (iso: string) => `${plainDay(iso)} ${iso.slice(0, 4)}`

/** The closes a set of ranges was worked out from: "24 December", or "23 or 24
 * December" when London and New York, or two runs of the job, differ, or "22 to
 * 24 December" when there are more. */
export function closeDays(of: readonly { asOf: string }[]): string {
  const days = [...new Set(of.map(o => o.asOf))].sort(), last = days.at(-1) ?? '', first = days[0] ?? ''
  return first === last ? plainDay(last) : `${first.slice(0, 7) === last.slice(0, 7) ? Number(first.slice(8, 10)) : plainDay(first)} ${days.length > 2 ? 'to' : 'or'} ${plainDay(last)}`
}

/** The same range on today's scale. After a split, or a change from pounds to
 * pence, the chart's price for that day is no longer the one the range began at. */
export function rescaled(o: ShareOutlook, candles: readonly Candle[] | null | undefined): ShareOutlook {
  const now = candles?.find(c => isoDay(c.t) === o.asOf)?.c, by = now ? now / o.price : 1
  return Math.abs(by - 1) < 0.1 ? o : { ...o, price: o.price * by, low: o.low * by, high: o.high * by }
}

/** The next 21 sessions of this share's exchange, as dates. */
export function sessionsAhead(asOf: string, sym: string): string[] {
  const days: string[] = [], exchange = exchangeFor(sym)
  for (let at = Date.parse(`${asOf}T12:00:00Z`) + 86_400_000; days.length < OUTLOOK_SESSIONS; at += 86_400_000) {
    const iso = new Date(at).toISOString().slice(0, 10)
    if (isTradingDay(exchange, iso)) days.push(iso)
  }
  return days
}

/** A move as a whole per cent, with its sign: −9%, +11%. */
export const signed = (share: number) => { const p = Math.round(share * 100); return `${p < 0 ? '−' : p > 0 ? '+' : ''}${Math.abs(p)}%` }

/** A price worked out, not paid: three figures are as many as the sums deserve. */
export function nearPrice(n: number, currency: string): string {
  const v = Number(n.toPrecision(3)), text = v >= 100 ? v.toLocaleString('en-GB', { maximumFractionDigits: 0 }) : v.toFixed(2)
  return currency === 'GBp' ? `${text}p` : `${currency === 'GBP' ? '£' : currency === 'USD' ? '$' : currency && `${currency} `}${text}`
}

/** Prices at which an ordinary month touches a loss limit this often. */
export function limitRows(o: ShareOutlook): { often: string; price: number; below: number }[] {
  return ([['1 month in 2', 50], ['1 month in 4', 25], ['1 month in 10', 10]] as const).map(([often, chance]) => {
    let near = 0, far = Math.min(0.99, o.move * 5)
    for (let i = 0; i < 40; i++) { const mid = (near + far) / 2; if ((touchChance(o, o.price * (1 - mid)) ?? 0) > chance) near = mid; else far = mid }
    return { often, price: o.price * (1 - far), below: far }
  })
}

/** What ordinary movement alone does to an idea's two levels. Null when the
 * price has already gone past one of them. */
export function ideaMovement(row: { side: 'long' | 'short'; stop: number; target: number }, o: ShareOutlook | null | undefined): string | null {
  if (!o || !(row.stop > 0) || !(row.target > 0)) return null
  const open = row.side === 'long' ? row.stop < o.price && o.price < row.target : row.target < o.price && o.price < row.stop
  return open ? `Within a month, ordinary movement alone reaches its loss limit ${touchWords(o, row.stop)} and its target ${touchWords(o, row.target)}.` : null
}
