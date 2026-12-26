import { describe, expect, it, vi } from 'vitest'
import { routeAi } from '../ai-insights.mts'
import { checkedRead, dailyFacts, writeDailyRead, DAILY_READ_KEY } from './dailyRead'
import { memoryStore } from './store'
import type { Candle } from '../../../shared/types'

const NOW = Date.parse('2026-12-26T07:00:00Z') / 1000
const spy: Candle[] = Array.from({ length: 30 }, (_, i) => ({ t: NOW - (31 - i) * 86_400, o: 1, h: 1, l: 1, c: 700 + i, v: 1 }))
// the records of 24 December, cut down
const seeded = async () => {
  const s = memoryStore()
  await s.write('engine-board', { date: '2026-12-24', regime: 'amber', board: [{ sym: 'IMB.L', side: 'long' }, { sym: 'MSTR', side: 'short' }, { sym: 'PEPG', side: 'long', watchOnly: true }] })
  await s.write('trial-record', { live: { graded: 794, beat: 302, avgExcessPct: -1.3 } })
  await s.write('news-desk', [{ title: 'Tobacco giant Imperial Brands set to leave UK stock market in £30bn takeover - BBC', source: 'BBC', score: 78, at: NOW - 3600 }, { title: 'Old news', source: 'X', score: 99, at: NOW - 9 * 86_400 }])
  await s.write('event-radar', { entries: [{ sym: 'APLD', name: 'Applied Digital', date: '2026-12-29' }] })
  return s
}
const GOOD = "The S&P 500 fund closed at 729.00 dollars. The market light is amber, so the signs are mixed. The app has 2 ideas still on trial, from Thursday's list. It expects a rise in Imperial Brands and a fall in MSTR. So far 302 of 794 ideas beat the market by at least 1 point without hitting their loss limit. Reports say Imperial Brands is set to leave the UK stock market in a £30bn takeover."

describe('the daily summary', () => {
  it('works from stored, dated facts', async () => {
    const { facts, headlines } = await dailyFacts(await seeded(), spy, NOW)
    const all = facts.join(' ')
    for (const part of ['closed at 729.00', 'market light is amber', "2 ideas still on trial, from Thursday's list", '302 of 794', 'Imperial Brands', 'MSTR', 'Applied Digital reports results on Tuesday 29 December']) expect(all).toContain(part)
    expect(all).not.toContain('PEPG')
    expect(headlines).toEqual([{ title: 'Tobacco giant Imperial Brands set to leave UK stock market in £30bn takeover', source: 'BBC' }])
  })
  it('keeps a good answer and removes the sentences it cannot support', async () => {
    const facts = await dailyFacts(await seeded(), spy, NOW)
    expect(checkedRead(`${GOOD} Microsoft will win. Power Gen Co rose 12%.`, facts)).toBe(GOOD)
    expect(checkedRead('Power Gen Co rose 12%. RenewCo leads. The market light is amber.', facts)).toBeNull()
  })
  it('prints the facts themselves when no model answers, or when the answer is made up', async () => {
    for (const llm of [async () => { throw new Error('quota') }, async () => ({ text: 'Power Gen Co rose 12%.', provider: 'groq' })]) {
      const store = await seeded()
      const read = await writeDailyRead(store, spy, NOW, llm)
      expect(read).toMatchObject({ provider: 'code', at: NOW, date: '2026-12-26' })
      expect(read.text).toContain('302 of 794')
      expect(await store.read(DAILY_READ_KEY)).toEqual(read)
    }
  })
  it('reaches every reader, not only the owner, and never an old one', async () => {
    const store = await seeded()
    const now = Math.floor(Date.now() / 1000)
    await store.write('licences', [{ key: 'lic', label: 'reader', createdAt: 1 }])
    await store.write(DAILY_READ_KEY, { text: GOOD, provider: 'groq', at: now - 3600, date: '2026-12-26' })
    const llm = vi.fn()
    for (const token of ['app', 'lic']) {
      const body = await (await routeAi(new Headers({ 'x-app-token': token }), { APP_TOKEN: 'app', GROQ_API_KEY: 'g' }, store, llm)).json()
      expect(body.data).toMatchObject({ text: GOOD, provider: 'groq' })
    }
    expect(llm).not.toHaveBeenCalled()
    // the record left behind on 10 July
    await store.write(DAILY_READ_KEY, { text: 'July', provider: 'groq', at: 1783691436 })
    const body = await (await routeAi(new Headers({ 'x-app-token': 'lic' }), { APP_TOKEN: 'app' }, store, llm)).json()
    expect(body.data).toEqual({ unconfigured: true, byok: true })
  })
})
