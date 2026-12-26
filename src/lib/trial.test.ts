import { describe, expect, it } from 'vitest'
import type { TrialRecord } from './apiViews'
import { allMonths, realOdds, spentReason, trialVerdict } from './trial'

const month = (m: string, r: number) => ({ month: m, startGBP: 10_000, endGBP: 10_000 * (1 + r / 100), returnPct: r, trades: 10, wins: 4 })
const mk = (o: { graded?: number; beat?: number; avg?: number | null; months?: ReturnType<typeof month>[]; losing?: number } = {}): TrialRecord => {
  const months = o.months ?? [month('2026-10', -4), month('2026-11', -6)]
  return {
    asOf: '2026-12-24', live: { graded: o.graded ?? 100, beat: o.beat ?? 38, avgExcessPct: o.avg === undefined ? -1.3 : o.avg },
    bands: [{ lo: 0, hi: 35, n: 29, beat: 9 }, { lo: 35, hi: 45, n: 270, beat: 70 }],
    book: { startGBP: 10_000, months, current: month('2026-12', 1.4), trades: 20, wins: 8, finishedMonths: months.length, losingMonths: o.losing ?? months.filter(m => m.returnPct < 0).length },
    spyMonths: [],
  }
}

describe('the verdict on the ideas', () => {
  it('says not so far, with the losing months in it', () => {
    const v = trialVerdict(mk())
    expect(v.title).toBe('Not so far')
    expect(v.text).toBe('38 of 100 marked ideas passed their test: at least 1 point ahead of the US market, without hitting the loss limit. The pretend £10,000 account lost money in all two finished months, and 8 of its 20 trades made money.')
  })
  it('will not judge on a handful', () => expect(trialVerdict(mk({ graded: 12, beat: 11 })).title).toBe('Too early to say'))
  it('needs a better average and no run of losing months before it says the ideas are ahead', () => {
    expect(trialVerdict(mk({ beat: 60, avg: -0.4 })).title).toBe('Not so far')
    expect(trialVerdict(mk({ beat: 60, avg: 2 })).title).toBe('Not so far')
    expect(trialVerdict(mk({ beat: 60, avg: 2, months: [month('2026-10', 3), month('2026-11', 1)] })).title).toBe('Ahead of the market so far')
  })
  it('counts losing months even when some won', () => expect(trialVerdict(mk({ months: [month('2026-09', 2), month('2026-10', -4), month('2026-11', 1)] })).text).toContain('lost money in one of three finished months'))
  it('shows the running month last, marked as unfinished', () => expect(allMonths(mk()).map(m => [m.month, !!m.open])).toEqual([['2026-10', false], ['2026-11', false], ['2026-12', true]]))
})

describe('what stated odds have been worth', () => {
  it('reads the band the odds fall in, from a share or a percentage', () => {
    expect(realOdds(mk(), 0.4)).toEqual({ inHundred: 26, n: 270 })
    expect(realOdds(mk(), 40)).toEqual({ inHundred: 26, n: 270 })
  })
  it('stays silent under 30 marked ideas, outside every band and without a record', () => {
    expect(realOdds(mk(), 0.3)).toBeNull()
    expect(realOdds(mk(), 0.9)).toBeNull()
    expect(realOdds(null, 0.4)).toBeNull()
  })
})

describe('an idea the price has overtaken', () => {
  const rise = { side: 'long' as const, target: 110, stop: 90 }, fall = { side: 'short' as const, target: 90, stop: 110 }
  it('says when it is too late or has failed, for a rise and for a fall', () => {
    expect(spentReason(rise, 112)).toMatch(/past its target/)
    expect(spentReason(rise, 89)).toMatch(/has failed/)
    expect(spentReason(fall, 88)).toMatch(/past its target/)
    expect(spentReason(fall, 111)).toMatch(/has failed/)
  })
  it('says nothing between the two, or without a price', () => {
    expect(spentReason(rise, 100)).toBeNull()
    expect(spentReason(rise, null)).toBeNull()
  })
})
