import { missingSession } from '../../../shared/engine/freshness'
import { isoDay } from '../../../shared/marketSessions'
import type { Candle, Quote } from '../../../shared/types'

// The daily feed is often a session late first thing in the morning, London
// names above all: the list is made before 07:00 and yesterday's bar has not
// been filled in. The same feed's 15-minute bars for yesterday ARE there, so the
// day is added up from those — real trades, not an estimate — and the closing
// price is the quote's own, which carries the closing auction.

/** One day's bar from its intraday bars. Null when the day has none. */
export function sessionBar(intraday: readonly Candle[], date: string, quote?: Pick<Quote, 'price' | 'asOf' | 'todayVolume'> | null): Candle | null {
  const bars = intraday.filter(c => isoDay(c.t) === date)
  if (!bars.length) return null
  const official = quote && isoDay(quote.asOf) === date && quote.price > 0 ? quote : null
  const c = official?.price ?? bars[bars.length - 1].c
  return {
    t: bars[0].t,
    o: bars[0].o,
    h: Math.max(c, ...bars.map(b => b.h)),
    l: Math.min(c, ...bars.map(b => b.l)),
    c,
    v: official?.todayVolume ?? bars.reduce((s, b) => s + b.v, 0),
  }
}

/** `candles`, with the last finished session added when the feed left it out.
 * One extra read, and only for a name whose tape is short. A failure, or a name
 * that did not trade, returns the tape as it was — the board then says so. */
export async function withLastSession(sym: string, candles: Candle[], nowSec: number, recent: (sym: string) => Promise<{ candles: Candle[]; quote: Quote }>): Promise<Candle[]> {
  const need = missingSession(sym, candles, nowSec)
  if (!need) return candles
  try {
    const { candles: intraday, quote } = await recent(sym)
    const last = isoDay(candles[candles.length - 1].t)
    const days = [...new Set(intraday.map(c => isoDay(c.t)))].filter(d => d > last && d <= need).sort()
    const added = days.map(d => sessionBar(intraday, d, quote)).filter((b): b is Candle => !!b)
    return added.length ? [...candles, ...added] : candles
  } catch {
    return candles
  }
}
