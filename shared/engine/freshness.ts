// IS THE PRICE BEHIND THIS IDEA STILL THE PRICE?
//
// On 24 December 2026 Imperial Brands was offered at 3,428p, the close of the
// 22nd, with a target of 3,646p. It had closed at 3,657p on the 23rd: the whole
// move was over before the list was printed. The feed had not yet carried the
// 23rd's bar, and nothing asked. Across the record, 56 of 85 London rows and
// about one US row in twenty were priced a session late.

import { exchangeFor, isCryptoSymbol } from '../symbols'
import { isoDay } from '../marketSessions'
import { completedSession } from '../rvol'
import type { Candle } from '../types'

export const STALE_PAST_TARGET = 'Price already past its target when the list was made'
export const STALE_PAST_STOP = 'Price already past its stop level when the list was made'
export const STALE_NO_PRICE = 'Latest price was missing'

/** Indices and futures keep other calendars; only shares are judged here. */
const isShare = (sym: string) => !/[\^=]/.test(sym) && !isCryptoSymbol(sym)

/** The finished session this tape should already contain but does not, or null. */
export function missingSession(sym: string, candles: readonly Candle[], nowSec: number): string | null {
  if (!isShare(sym) || !candles.length) return null
  const need = completedSession(exchangeFor(sym), nowSec)
  return isoDay(candles[candles.length - 1].t) < need ? need : null
}

/** Why this row must not be offered, in the reader's words, or null when it may be.
 * `quote` is the freshest price there is; one older than the last bar is ignored,
 * and so is one so far from the entry that the two cannot be in the same units. */
export function staleReason(
  row: { sym: string; side: 'long' | 'short'; entry: number; stop: number; target: number },
  candles: readonly Candle[] | null | undefined,
  quote: { price: number; asOf: number } | null | undefined,
  nowSec: number,
): string | null {
  if (!isShare(row.sym)) return null
  const last = candles?.[candles.length - 1]
  const comparable = (p: number) => Number.isFinite(p) && p > 0 && p < row.entry * 3 && p > row.entry / 3
  const prices = [
    last?.c,
    quote && (!last || isoDay(quote.asOf) >= isoDay(last.t)) ? quote.price : undefined,
  ].filter((p): p is number => p != null && comparable(p))
  const price = prices[prices.length - 1]
  if (price != null) {
    if (row.side === 'long' ? price >= row.target : price <= row.target) return STALE_PAST_TARGET
    if (row.side === 'long' ? price <= row.stop : price >= row.stop) return STALE_PAST_STOP
  }
  return !last || missingSession(row.sym, candles!, nowSec) ? STALE_NO_PRICE : null
}
