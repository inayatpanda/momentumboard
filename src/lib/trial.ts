import type { TrialMonth, TrialRecord } from './apiViews'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const monthName = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1] ?? iso
export const shortMonth = (iso: string) => monthName(iso).slice(0, 3)
const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
const word = (n: number) => NUMBERS[n] ?? String(n)

/** The answer to "do the ideas work?", from the figures and nothing else. An
 * idea PASSES when it ends at least one point ahead of the market without first
 * hitting its loss limit; ending a shade ahead is a lower bar and is not what
 * `beat` counts, so the words never say simply "beat the market". */
export function trialVerdict(t: TrialRecord): { title: string; text: string } {
  const { graded, beat, avgExcessPct } = t.live, { finishedMonths: months, losingMonths: lost, trades, wins } = t.book
  if (graded < 30) return { title: 'Too early to say', text: `${graded ? `Only ${graded} ideas have` : 'No idea has'} been marked so far. It takes at least 30 to learn anything.` }
  const good = (avgExcessPct ?? 0) > 0 && lost * 2 <= months
  const book = months ? ` The pretend £10,000 account lost money in ${lost === months && months > 1 ? `all ${word(months)}` : `${word(lost)} of ${word(months)}`} finished ${months === 1 ? 'month' : 'months'}${trades ? `, and ${wins} of its ${trades} trades made money` : ''}.` : ''
  return { title: good ? 'Ahead of the market so far' : 'Not so far', text: `${beat} of ${graded} marked ideas passed their test: at least 1 point ahead of the US market, without hitting the loss limit.${book}` }
}

/** What odds like these have really been worth; null until 30 have been marked. */
export function realOdds(t: TrialRecord | null | undefined, probability: number): { inHundred: number; n: number } | null {
  const p = probability <= 1 ? probability * 100 : probability
  const band = t?.bands.find(b => p >= b.lo && (p < b.hi || b.hi === 100))
  return band && band.n >= 30 ? { inHundred: Math.round((band.beat / band.n) * 100), n: band.n } : null
}

export const allMonths = (t: TrialRecord): (TrialMonth & { open?: boolean })[] => [...t.book.months.slice(-6), ...(t.book.current ? [{ ...t.book.current, open: true }] : [])]

/** An idea whose price has already gone past where it was meant to end. */
export function spentReason(row: { side: 'long' | 'short'; target: number; stop: number }, price: number | null | undefined): string | null {
  if (price == null || !(price > 0) || !(row.target > 0) || !(row.stop > 0)) return null
  const up = row.side === 'long'
  if (up ? price >= row.target : price <= row.target) return 'Already past its target. Too late to follow.'
  if (up ? price <= row.stop : price >= row.stop) return 'Already past its loss limit. This idea has failed.'
  return null
}
