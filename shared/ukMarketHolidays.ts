// London Stock Exchange closures — the England and Wales bank holidays, computed
// rather than listed, for the same reason the New York ones are (see
// usMarketHolidays.ts). One-off bank holidays (a coronation, a jubilee) are
// announced by the government and cannot be computed: add them to EXTRA.

import { easterSunday } from './usMarketHolidays'

const EXTRA = new Set<string>([])

const iso = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10)
const dow = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d)).getUTCDay()
const firstMonday = (y: number, m: number) => iso(y, m, 1 + ((8 - dow(y, m, 1)) % 7))
const lastMonday = (y: number, m: number) => {
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return iso(y, m, last - ((dow(y, m, last) + 6) % 7))
}

/** New Year's Day falls back to the Monday; Christmas and Boxing Day push past
 * each other as well as the weekend (Sat+Sun become Mon+Tue; Fri+Sat become
 * Fri+Mon; Sun+Mon become Tue+Mon — the same two dates either way round). */
function holidaysForYear(y: number): string[] {
  const easter = easterSunday(y)
  const jan1 = dow(y, 0, 1)
  const dec25 = dow(y, 11, 25)
  return [
    iso(y, 0, jan1 === 6 ? 3 : jan1 === 0 ? 2 : 1),
    iso(y, easter.m, easter.d - 2), // Good Friday
    iso(y, easter.m, easter.d + 1), // Easter Monday
    firstMonday(y, 4), // early May
    lastMonday(y, 4), // spring
    lastMonday(y, 7), // summer
    ...(dec25 === 5 ? [iso(y, 11, 25), iso(y, 11, 28)] : dec25 === 6 ? [iso(y, 11, 27), iso(y, 11, 28)] : dec25 === 0 ? [iso(y, 11, 26), iso(y, 11, 27)] : [iso(y, 11, 25), iso(y, 11, 26)]),
  ]
}

/** Is `isoDate` (YYYY-MM-DD) a day London does not trade? Weekends are the
 * caller's own concern, as in `isUsMarketHoliday`. */
export function isUkMarketHoliday(isoDate: string): boolean {
  const y = Number(isoDate.slice(0, 4))
  return Number.isFinite(y) && (EXTRA.has(isoDate) || holidaysForYear(y).includes(isoDate))
}

/** London closes at 12:30 on 24 and 31 December when they are trading days. */
export function isUkEarlyClose(isoDate: string): boolean {
  if (!/-12-(24|31)$/.test(isoDate) || isUkMarketHoliday(isoDate)) return false
  const day = new Date(`${isoDate}T12:00:00Z`).getUTCDay()
  return day !== 0 && day !== 6
}
