import { describe, expect, it } from 'vitest'
import { memoryStore } from './store'
import { publishFreeVideoExtract } from './nativeVideo'
import { catchUpSocialClaims, SOCIAL_LEDGER_KEY } from './socialLedger'
import { creditChannels } from '../../../shared/engine/channelCred'
import { summarizeSocialOutcomes, type SocialOutcomeRecord } from '../../../shared/engine/socialOutcomes'
import type { VideoExtract } from './videoTrends'

const claim = (id: string, sym: string, over = {}) => ({ id, sym, stance: 'bull', sourceMatch: 'matched', identityMatched: true, unconditional: true, evidenceQuote: 'x', ...over })
const extract = (n: number, at: number, claims: unknown[]): VideoExtract => ({
  url: `https://www.youtube.com/watch?v=abcdefghij${n}`, title: 't', channel: 'Meet Kevin', channelId: 'UC1', at, tickers: [], themes: [], claims, via: 'local',
} as unknown as VideoExtract)
const NOW = 1_798_272_000
const ledger = async (store: ReturnType<typeof memoryStore>) => (await store.read<SocialOutcomeRecord[]>(SOCIAL_LEDGER_KEY)) ?? []

describe('the video record', () => {
  it('starts tracking when the free worker publishes, which it had not done since 20 October', async () => {
    const store = memoryStore()
    const now = Math.floor(Date.now() / 1000)
    expect(await publishFreeVideoExtract(store, extract(1, now, [claim('a', 'NVDA')]), now)).toBe('published')
    expect(await ledger(store)).toMatchObject([{ sym: 'NVDA', channel: 'Meet Kevin' }])
    expect((await ledger(store))[0].availableAt).toBeGreaterThanOrEqual(now)
  })
  it('a busy record never undoes a publication', async () => {
    const store = memoryStore()
    const failing = { ...store, write: async (k: string, v: unknown) => { if (k === SOCIAL_LEDGER_KEY) throw new Error('busy'); await store.write(k, v) } }
    expect(await publishFreeVideoExtract(failing, extract(1, NOW, [claim('a', 'NVDA')]), NOW)).toBe('published')
    expect(await store.read('video-extracts')).toHaveLength(1)
  })
  it('catches up what was missed, once, from the time each claim reached the app', async () => {
    const store = memoryStore()
    await store.write('video-extracts', [
      extract(2, NOW - 100, [claim('b', 'TSLA'), claim('n', 'AMD', { stance: 'neutral' }), claim('v', 'AAPL', { sourceMatch: 'visual-unchecked', identityMatched: false })]),
      extract(1, NOW - 900, [claim('a', 'NVDA')]),
      extract(3, NOW + 500, [claim('future', 'META')]),
    ])
    expect(await catchUpSocialClaims(store, NOW)).toBe(2)
    expect((await ledger(store)).map(r => [r.sym, r.availableAt])).toEqual([['NVDA', NOW - 900], ['TSLA', NOW - 100]])
    expect(await catchUpSocialClaims(store, NOW)).toBe(0)
    expect(await ledger(store)).toHaveLength(2)
  })
  it('stops at its limit and finishes next time', async () => {
    const store = memoryStore()
    await store.write('video-extracts', [1, 2, 3].map(n => extract(n, NOW - n, [claim(`c${n}`, 'NVDA')])))
    expect(await catchUpSocialClaims(store, NOW, 2)).toBe(2)
    expect(await catchUpSocialClaims(store, NOW, 2)).toBe(1)
  })
})

describe('the channel scores', () => {
  const app = (excessPct: number) => ({ entryAt: 1, exitAt: 2, measuredAt: 3, rawPct: 0, benchmarkPct: 0, excessPct, costPct: 0.2 })
  const rec = (id: string, sym: string, over: Partial<SocialOutcomeRecord> = {}) => ({ id, campaignId: id, sourceUrl: 'u/1', channel: 'Meet Kevin', sym, stance: 'bull', availableAt: 9, ...over }) as SocialOutcomeRecord
  it('one channel is one line, though its first records carried no channel id', () => {
    const { channels } = summarizeSocialOutcomes([rec('a', 'NVDA', { app: app(2) }), rec('b', 'TSLA', { app: app(-1), channelId: 'UC1' })])
    expect(channels).toMatchObject([{ channel: 'Meet Kevin', n: 2, hits: 1 }])
  })
  it('move again when a call finishes, and count nothing twice', () => {
    const before = { 'Meet Kevin': { graded: 29, hits: 19, sumExcess: 61.7, recent: [{ key: 'u/1|OLD', at: 1, sym: 'OLD', stance: 'bull', hit: true }] } }
    const records = [rec('a', 'NVDA', { app: app(2) }), rec('b', 'NVDA', { app: app(2) }), rec('c', 'OLD', { app: app(5) }), rec('d', 'TSLA'), rec('e', 'AMD', { app: app(1), campaignId: 'a' }), rec('f', 'CRWV', { app: app(-3) })]
    const once = creditChannels(before, records)
    expect(once.added).toBe(2)
    expect(once.state['Meet Kevin']).toMatchObject({ graded: 31, hits: 20, sumExcess: 60.7 })
    expect(creditChannels(once.state, records).added).toBe(0)
    expect(before['Meet Kevin'].graded).toBe(29)
  })
})
