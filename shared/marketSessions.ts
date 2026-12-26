// WHICH DAYS A MARKET TRADED, AND WHEN ITS LAST SESSION ENDED — one answer for
// every caller that used to check weekends only. The alerts, the relative-volume
// sums and the freshness check on the engine's ideas all read it from here.

import type { Exchange } from './symbols'
import { isUkEarlyClose, isUkMarketHoliday } from './ukMarketHolidays'
import { isUsEarlyClose, isUsMarketHoliday } from './usMarketHolidays'

const DAY = 86_400
export const isoDay = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10)

/** Did/does this exchange hold a session on `isoDate`? Crypto always does. */
export function isTradingDay(exchange: Exchange, isoDate: string): boolean {
  if (exchange === 'CRYPTO') return true
  const dow = new Date(`${isoDate}T12:00:00Z`).getUTCDay()
  if (dow === 0 || dow === 6) return false
  return exchange === 'US' ? !isUsMarketHoliday(isoDate) : !isUkMarketHoliday(isoDate)
}

/** The local closing hour on a shortened day, or null on an ordinary one. */
export function earlyCloseHour(exchange: 'US' | 'LSE', isoDate: string): number | null {
  if (exchange === 'US') return isUsEarlyClose(isoDate) ? 13 : null
  return isUkEarlyClose(isoDate) ? 12.5 : null
}

/** The most recent session that has CLOSED at `nowSec`, as YYYY-MM-DD.
 * `closeHourUtc` is the caller's (rvol.sessionUtcHours) so that daylight saving
 * and half days are decided in one place. Crypto's day ends at midnight UTC. */
export function lastCompletedSession(exchange: Exchange, nowSec: number, closeHourUtc: (exchange: 'US' | 'LSE', sec: number) => number): string {
  for (let back = 0; back < 15; back++) {
    const sec = nowSec - back * DAY
    const day = isoDay(sec)
    if (!isTradingDay(exchange, day)) continue
    if (back > 0) return day
    if (exchange === 'CRYPTO') continue
    const d = new Date(nowSec * 1000)
    if (d.getUTCHours() + d.getUTCMinutes() / 60 >= closeHourUtc(exchange, nowSec)) return day
  }
  return isoDay(nowSec - DAY)
}
