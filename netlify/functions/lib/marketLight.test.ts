import { describe, expect, it } from 'vitest'
import { currentLight } from './marketLight'
import { memoryStore } from './store'
import type { Candle } from '../../../shared/types'

const at = (iso: string) => Date.parse(iso) / 1000
const rising: Candle[] = Array.from({ length: 120 }, (_, i) => ({ t: 1_780_000_000 + i * 86_400, o: 100 + i, h: 101 + i, l: 99 + i, c: 100 + i, v: 1 }))
const vix = (c: number) => async () => [{ t: 1, o: c, h: c, l: c, c, v: 1 }]
const board = async (over: object) => { const s = memoryStore(); await s.write('engine-board', { date: '2026-12-24', generatedAt: at('2026-12-24T06:42:00Z'), regime: 'amber', breadthPct: 0.2, ...over }); return s }
const XMAS_EVE = at('2026-12-24T06:50:00Z')

describe('one market light', () => {
  it("is the engine's own when a list exists for the session", async () => {
    expect(await currentLight(await board({}), rising, rising, XMAS_EVE, { forTodaysPaper: true, candles: vix(15) })).toBe('amber')
  })
  it('stands over the weekend and the holiday, so the paper and the app agree', async () => {
    for (const t of ['2026-12-25T06:50:00Z', '2026-12-26T06:50:00Z', '2026-12-28T05:00:00Z']) {
      expect(await currentLight(await board({}), rising, rising, at(t), { candles: vix(15) })).toBe('amber')
    }
  })
  it('is worked out the same way, with breadth and fear, when the list is missing', async () => {
    const monday = at('2026-12-28T06:50:00Z')
    const s = await board({ regime: 'red' })
    expect(await currentLight(s, rising, rising, monday, { forTodaysPaper: true, candles: vix(15) })).toBe('amber') // green index, thin breadth
    const broad = await board({ breadthPct: 0.8 })
    expect(await currentLight(broad, rising, rising, monday, { forTodaysPaper: true, candles: vix(15) })).toBe('green')
    expect(await currentLight(broad, rising, rising, monday, { forTodaysPaper: true, candles: vix(40) })).toBe('red')
    expect(await currentLight(memoryStore(), null, rising, monday, { candles: vix(15) })).toBe('unknown')
  })
})
