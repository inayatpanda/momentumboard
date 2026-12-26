import { describe, expect, it, vi } from 'vitest'
import { assembleAssessment, checkedCause, fetchEventHeadlines, measuredFacts, projectDossiers, type DossierSource } from './eventDossier'
import { confirmShock, contractSymbols, detectShock, MACRO_ASSETS } from './macroEvents'
import type { Candle } from '../../../shared/types'

const oil = MACRO_ASSETS[0]
const gas = MACRO_ASSETS.find(a => a.sym === 'NG=F')!
const src = (title: string, source = 'Reuters'): DossierSource => ({ title, source, url: 'https://x', at: 1 })
const answer = (cause: string | null, headlines = [1]) => JSON.stringify({ cause, headlines })

// the stored record of 17 December 2026, as it was sent to the reader
const stored = {
  kind: 'shock', sym: 'NG=F', name: 'Natural Gas', movePct: -6.6, dir: 'down', price: 3.618, at: 1797528171,
  analogues: { n: 144, median5: -1.1, p75_5: -7.3, median20: 1.1, maxExt5: -23 },
  assessment: '1. **What Happened:** NatGas dropped with zero breaking headlines. *Bleeds:* Power Gen Co (LSE: PGC), RenewCo (LSE: RCO).',
}

describe('the cause of an event', () => {
  it('is never written without headlines', () => {
    expect(checkedCause(answer('A surprise storage build hit prices.'), gas, [])).toBeNull()
    const text = assembleAssessment(stored as never, gas, null, [])
    expect(text).toContain('No news report explaining this move was found')
    expect(text).not.toMatch(/\([A-Z.]{2,6}\)|EQT|Antero/)
  })
  it('keeps what the headline says', () => {
    const s = [src('Oil slides 4% as OPEC+ agrees to raise output from February')]
    expect(checkedCause(answer('Oil fell after OPEC+ agreed to raise output from February.'), oil, s, [-4.1])).toBe('Oil fell after OPEC+ agreed to raise output from February.')
    expect(checkedCause(answer('Oil fell 4.1% after OPEC+ agreed to raise output.'), oil, s, [-4.1])).toContain('4.1%')
  })
  it('drops invented companies, tickers, reports and figures, sentence by sentence', () => {
    const s = [src('Natural gas falls as warm weather cuts heating demand')]
    const bad = [
      'Power Gen Co (LSE: PGC) will gain from cheaper fuel.',
      'RenewCo suffers most.',
      'Storage rose by 6.5m barrels, more than expected.',
      'The Energy Information Administration reported a larger build.',
      'Traders sold $PGC.',
    ]
    for (const b of bad) expect(checkedCause(answer(b), gas, s, [-6.6]), b).toBeNull()
    expect(checkedCause(answer(`Warm weather cut demand for heating. ${bad[0]}`), gas, s, [-6.6])).toBe('Warm weather cut demand for heating.')
  })
  it('allows a real company from the app directory, but not a cause without a cited headline', () => {
    const s = [src('Oil jumps after refinery fire')]
    expect(checkedCause(answer('A refinery fire lifted oil, which helps Exxon Mobil.'), oil, s)).toContain('Exxon Mobil')
    expect(checkedCause(answer('A refinery fire lifted oil.', []), oil, s)).toBeNull()
    expect(checkedCause('no json', oil, s)).toBeNull()
    expect(checkedCause(answer(null), oil, s)).toBeNull()
  })
})

describe('write-ups already stored', () => {
  it('keep their measurements and lose the prose nothing supports', () => {
    const [d] = projectDossiers([stored])
    expect(d.assessment).not.toMatch(/PGC|RenewCo|profit/i)
    expect(d.assessment).toContain('Natural Gas fell 6.6% in one session, to 3.618.')
    expect(d.assessment).toContain('there were 144 falls of about this size or larger')
    expect(d).toMatchObject({ verified: false, sources: [], movePct: -6.6, analogues: { n: 144 } })
  })
  it('drop the same move announced again, and the gas contract change', () => {
    const again = { ...stored, movePct: -6.7, at: 1797582245 } // the next morning
    const roll = { ...stored, movePct: -11.8, price: 3.125, at: 1798187128 } // Christmas Day
    const later = { ...stored, sym: 'CL=F', name: 'WTI Crude Oil', movePct: -4.1, at: 1798046603 }
    expect(projectDossiers([stored, again, roll, later]).map(d => d.name)).toEqual(['Natural Gas', 'WTI Crude Oil'])
  })
  it('leave a checked write-up as it is', () => {
    const d = { ...stored, verified: true, assessment: 'checked', sources: [src('x')], cause: null }
    expect(projectDossiers([d])).toEqual([d])
  })
  it('say plainly when there is nothing to compare with', () => {
    expect(measuredFacts({ ...stored, kind: 'shock', analogues: { n: 0, median5: null, p75_5: null, median20: null, maxExt5: null } })).toContain('no record to compare it with')
  })
})

describe('a change of contract is not a fall in price', () => {
  // Yahoo daily closes, 22-24 December 2026
  const bars = (...c: number[]): Candle[] => c.map((x, i) => ({ t: 1797908400 + i * 86_400, o: x, h: x, l: x, c: x, v: 1 }))
  const now = Date.parse('2026-12-24T14:30:00Z') / 1000
  const contracts: Record<string, Candle[]> = { 'NGF27.NYM': bars(3.579, 3.543, 3.444), 'NGG27.NYM': bars(3.181, 3.181, 3.125) }
  const chart = async (s: string) => contracts[s] ?? null
  it('names the next contracts', () => expect(contractSymbols('NG=F', now)).toEqual(['NGZ26.NYM', 'NGF27.NYM', 'NGG27.NYM', 'NGH27.NYM']))
  it('refuses the 11.8% fall announced on 25 December', async () => {
    const seen = detectShock(gas, bars(3.579, 3.543, 3.125))!
    expect(seen.movePct).toBe(-11.8)
    expect(await confirmShock(gas, seen, 3.125, now, chart)).toBeNull()
  })
  it('keeps a real one, and keeps the reading when no contract can be found', async () => {
    const real = detectShock(gas, bars(3.6, 3.2))!
    expect(await confirmShock(gas, real, 3.2, now, async s => (s === 'NGF27.NYM' ? bars(3.6, 3.2) : null))).toMatchObject({ movePct: -11.1 })
    expect(await confirmShock(gas, real, 3.2, now, async () => null)).toBe(real)
  })
})

describe('the headline search', () => {
  it('asks about the asset, and keeps title, outlet, address and time', async () => {
    const now = Date.parse('2026-12-24T12:00:00Z') / 1000
    const item = (t: string, d: string) => `<item><title>${t} - Reuters</title><link>https://n/1</link><pubDate>${d}</pubDate><source url="https://reuters.com">Reuters</source></item>`
    const f = vi.fn(async () => new Response(`<rss>${item('Gas slips', 'Thu, 24 Dec 2026 09:00:00 GMT')}${item('Old story', 'Thu, 10 Dec 2026 09:00:00 GMT')}</rss>`))
    expect(await fetchEventHeadlines(gas, now, f as never)).toEqual([{ title: 'Gas slips', source: 'Reuters', url: 'https://n/1', at: Date.parse('2026-12-24T09:00:00Z') / 1000 }])
    expect(String((f.mock.calls as unknown[][])[0][0])).toContain('natural%20gas%20price')
  })
})
