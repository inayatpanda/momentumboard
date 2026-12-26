import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Router } from 'wouter'
import type { TrialRecord } from '../../lib/apiViews'
import { TrialPanel } from './TrialPanel'

const month = (m: string, returnPct: number) => ({ month: m, startGBP: 10_000, endGBP: 10_000, returnPct, trades: 5, wins: 2 })
const trial: TrialRecord = {
  asOf: '2026-12-24', live: { graded: 794, beat: 302, avgExcessPct: -1.3 },
  bands: [{ lo: 0, hi: 35, n: 12, beat: 4 }, { lo: 35, hi: 45, n: 270, beat: 70 }],
  book: { startGBP: 10_000, months: [month('2026-10', -4.1), month('2026-11', -6.7)], current: month('2026-12', 1.4), trades: 104, wins: 42, finishedMonths: 2, losingMonths: 2 }, spyMonths: [],
}
const show = (p: Partial<Parameters<typeof TrialPanel>[0]> = {}) => render(<Router base="/app"><TrialPanel trial={trial} refresh={() => {}} refreshing={false} {...p} /></Router>)

describe('the trial record', () => {
  it('answers first, then gives every month, losing ones included', () => {
    show()
    expect(screen.getByText('Not so far.')).toBeInTheDocument()
    expect(screen.getByText(/finished 1\.3% behind the market/)).toBeInTheDocument()
    const months = within(screen.getByRole('figure')).getAllByRole('listitem').map(li => li.textContent)
    expect(months).toEqual(['−4.1%Oct', '−6.7%Nov', '+1.4%Dec so far'])
    expect(screen.queryByRole('table')).toBeNull()
  })
  it('on Results puts the odds beside what happened, and says when too few were marked', () => {
    show({ full: true, ordinary: 0.354 })
    const rows = within(screen.getByRole('table')).getAllByRole('row').slice(1).map(r => within(r).getAllByRole('cell').map(c => c.textContent))
    expect(rows).toEqual([['Under 35 in 100', 'Too few to say', '12'], ['35 to 44 in 100', '26 in 100', '270']])
    expect(screen.getByText('That is 38 in 100. An ordinary stock passes the same test about 35 times in 100.')).toBeInTheDocument()
  })
  it('offers a retry when the record cannot be read', () => {
    show({ trial: null, error: 'offline' })
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument()
  })
})
