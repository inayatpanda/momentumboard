import { describe, expect, it } from 'vitest'
import { isTradingDay } from './marketSessions'
import { completedSession, isMarketOpen, sessionElapsedFraction, sessionUtcHours } from './rvol'
import { isUkMarketHoliday } from './ukMarketHolidays'
import { isUsEarlyClose } from './usMarketHolidays'

const at = (iso: string) => Date.parse(iso) / 1000

describe('England and Wales bank holidays', () => {
  // gov.uk/bank-holidays
  const published: Record<string, string[]> = {
    2026: ['01-01', '04-03', '04-06', '05-04', '05-25', '08-31', '12-25', '12-28'],
    2027: ['01-01', '03-26', '03-29', '05-03', '05-31', '08-30', '12-27', '12-28'],
    2028: ['01-03', '04-14', '04-17', '05-01', '05-29', '08-28', '12-25', '12-26'],
  }
  it.each(Object.keys(published))('matches the published list for %s', year => {
    const found: string[] = []
    for (let d = new Date(`${year}-01-01T12:00:00Z`); d.getUTCFullYear() === Number(year); d = new Date(d.getTime() + 86_400_000)) {
      const iso = d.toISOString().slice(0, 10)
      if (isUkMarketHoliday(iso)) found.push(iso.slice(5))
    }
    expect(found).toEqual(published[year])
  })
})

describe('is the market open', () => {
  it('is shut on Christmas Day, when an alert was sent at 15:30', () => {
    expect(isMarketOpen('US', at('2026-12-25T15:30:00Z'))).toBe(false)
    expect(isMarketOpen('LSE', at('2026-12-25T10:00:00Z'))).toBe(false)
    expect(isMarketOpen('CRYPTO', at('2026-12-25T10:00:00Z'))).toBe(true)
  })
  it('keeps the two countries apart', () => {
    const boxingMonday = at('2026-12-28T15:30:00Z')
    expect(isMarketOpen('LSE', boxingMonday)).toBe(false)
    expect(isMarketOpen('US', boxingMonday)).toBe(true)
    const thanksgiving = at('2026-11-26T15:30:00Z')
    expect(isMarketOpen('US', thanksgiving)).toBe(false)
    expect(isMarketOpen('LSE', thanksgiving)).toBe(true)
  })
  it('trades in New York on 31 December when New Year is a Saturday', () => {
    expect(isTradingDay('US', '2021-12-31')).toBe(true)
    expect(isTradingDay('US', '2027-12-31')).toBe(true)
    expect(isTradingDay('US', '2023-01-02')).toBe(false) // a Sunday still moves to the Monday
  })

  it('knows the half days', () => {
    expect(isUsEarlyClose('2026-11-27')).toBe(true)
    expect(isUsEarlyClose('2026-12-24')).toBe(true)
    expect(isUsEarlyClose('2026-07-03')).toBe(false) // the observed holiday itself
    expect(isUsEarlyClose('2028-07-03')).toBe(true)
    expect(isMarketOpen('US', at('2026-12-24T17:55:00Z'))).toBe(true)
    expect(isMarketOpen('US', at('2026-12-24T18:05:00Z'))).toBe(false)
    expect(isMarketOpen('LSE', at('2026-12-24T12:35:00Z'))).toBe(false)
    expect(sessionUtcHours('US', at('2026-12-24T12:00:00Z')).close).toBe(21) // the ledger's own hours do not move
  })
  it('does not divide a finished day by the first five minutes of a holiday', () => {
    expect(sessionElapsedFraction('US', at('2026-12-25T14:35:00Z'))).toBe(1)
    expect(sessionElapsedFraction('US', at('2026-12-23T14:35:00Z'))).toBe(0.05)
  })
})

describe('the last finished session', () => {
  it('steps back over weekends and holidays, per exchange', () => {
    expect(completedSession('LSE', at('2026-12-24T06:30:00Z'))).toBe('2026-12-23') // the morning IMB.L was published
    expect(completedSession('US', at('2026-12-26T12:00:00Z'))).toBe('2026-12-24')
    expect(completedSession('LSE', at('2026-12-29T07:00:00Z'))).toBe('2026-12-24')
    expect(completedSession('US', at('2026-12-29T07:00:00Z'))).toBe('2026-12-28')
    expect(completedSession('US', at('2026-12-24T18:30:00Z'))).toBe('2026-12-24') // shut early
    expect(completedSession('CRYPTO', at('2026-12-26T12:00:00Z'))).toBe('2026-12-25')
    expect(isTradingDay('LSE', '2026-12-28')).toBe(false)
  })
})
