import { describe, expect, it, vi } from 'vitest'
import { bandsOf, computeTrialRecord, dropDayCount, ideasLine, marketMonths, readTrialRecord, recordSentence, storeTrialRecord, TRIAL_KEY } from './trialRecord'
import { memoryStore } from './store'
import { ENGINE_MODEL_VERSION } from '../../../shared/engine/calibration'
import type { Prediction } from '../../../shared/engine/types'
import type { Candle } from '../../../shared/types'

const NOW = Date.parse('2026-12-26T09:00:00Z') / 1000
const call = (probability: number, hit: boolean | null, over: object = {}) =>
  ({ sym: 'X', side: 'long', probability, modelVersion: ENGINE_MODEL_VERSION, ...(hit == null ? {} : { outcome21: { hit, excessPct: hit ? 4 : -4, rawPct: 0, spyPct: 0, stopped: false } }), ...over }) as unknown as Prediction
const bar = (day: string, c: number): Candle => ({ t: Date.parse(`${day}T14:30:00Z`) / 1000, o: c, h: c, l: c, c, v: 1 })
const SPY = [bar('2026-09-30', 100), bar('2026-10-15', 50), bar('2026-10-30', 110), bar('2026-11-30', 99), bar('2026-12-24', 108.9)]

// the live figures of 24 December 2026
const seeded = async () => {
  const store = memoryStore()
  await store.write('engine-scorecard', { lifetime: { live: { graded: 794, hits: 302, sumExcess: -1034.8 } }, updatedAt: Date.parse('2026-12-24T06:42:42Z') / 1000 })
  await store.write('paper-months', [{ month: '2026-11', startGBP: 10000, endGBP: 9330.1, returnPct: -6.7, trades: 26, wins: 11 }, { month: '2026-10', startGBP: 10000, endGBP: 9588.91, returnPct: -4.11, trades: 23, wins: 9 }])
  await store.write('paper-book', { month: '2026-12', startGBP: 10000, cash: 1, positions: [], closed: [{ plGBP: 5 }, { plGBP: -5 }], history: [{ date: '2026-12-24', equity: 10137.26 }] })
  await store.write('predictions-index', ['2026-10-19', '2026-10-20', '2026-12-24'])
  await store.write('predictions:2026-10-19', [call(0.4, true, { modelVersion: ENGINE_MODEL_VERSION - 1 })])
  await store.write('predictions:2026-10-20', [call(0.38, true), call(0.4, false), call(0.34, false), call(0.6, true), call(0.4, true, { shadow: true }), call(0.4, true, { cohort: 'crypto' }), call(0.4, true, { wildcard: {} })])
  await store.write('predictions:2026-12-24', [call(0.4, null)])
  return store
}

describe('the honest record', () => {
  it('reports the live figures, the pretend account and the market side by side', async () => {
    expect(await computeTrialRecord(await seeded(), SPY, NOW)).toEqual({
      asOf: '2026-12-24',
      live: { graded: 794, beat: 302, avgExcessPct: -1.3 },
      bands: [{ lo: 0, hi: 35, n: 1, beat: 0 }, { lo: 35, hi: 45, n: 2, beat: 1 }, { lo: 45, hi: 55, n: 0, beat: 0 }, { lo: 55, hi: 100, n: 1, beat: 1 }],
      book: {
        startGBP: 10000,
        months: [{ month: '2026-10', startGBP: 10000, endGBP: 9588.91, returnPct: -4.11, trades: 23, wins: 9 }, { month: '2026-11', startGBP: 10000, endGBP: 9330.1, returnPct: -6.7, trades: 26, wins: 11 }],
        current: { month: '2026-12', startGBP: 10000, endGBP: 10137.26, returnPct: 1.37, trades: 2, wins: 1 },
        trades: 49, wins: 20, finishedMonths: 2, losingMonths: 2,
      },
      spyMonths: [{ month: '2026-10', returnPct: 10 }, { month: '2026-11', returnPct: -10 }, { month: '2026-12', returnPct: 10 }],
      beatMeans: expect.stringContaining('at least 1 point'),
      bandsSince: '2026-10-20',
      whole: true,
    })
  })
  it('puts a stated 35 per cent in the band that starts there', () => {
    expect(bandsOf([call(0.35, true), call(0.349, true), call(1, true)]).map(b => b.n)).toEqual([1, 1, 0, 1])
  })
  it('leaves out a month whose start is unknown', () => {
    expect(marketMonths([bar('2026-12-01', 1)], ['2026-12'])).toEqual([])
  })
  it('is worked out once for a reader, then served as stored', async () => {
    const store = await seeded()
    const spy = vi.fn(async () => SPY)
    const first = await readTrialRecord(store, spy, NOW)
    expect(await store.read(TRIAL_KEY)).toEqual(first)
    expect(await readTrialRecord(store, spy, NOW)).toEqual(first)
    expect(spy).toHaveBeenCalledTimes(1)
  })
  it('never stores part of the record, or one without the market beside it', async () => {
    const store = await seeded()
    expect(await computeTrialRecord(store, SPY, NOW, { deadlineMs: Date.now() - 1 })).toBeNull()
    expect((await readTrialRecord(store, async () => null, NOW))?.live.graded).toBe(794)
    expect(await store.read(TRIAL_KEY)).toBeNull()
    await storeTrialRecord(store, SPY, NOW)
    expect(await store.read(TRIAL_KEY)).toMatchObject({ live: { graded: 794 } })
  })
  it('keeps a count that was cut short to itself: no start day, and never stored', async () => {
    const store = await seeded()
    const days = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10))
    await store.write('predictions-index', days)
    for (const d of days) await store.write(`predictions:${d}`, [call(0.4, true)])
    const part = await readTrialRecord(store, async () => SPY, NOW)
    expect(part).toMatchObject({ live: { graded: 794 }, bandsSince: null })
    expect(part?.whole).toBeUndefined()
    expect(await store.read(TRIAL_KEY)).toBeNull()
    expect(await storeTrialRecord(store, SPY, NOW)).toMatchObject({ bandsSince: '2026-10-01', whole: true })
    // one stored by the first release, before it knew the difference, is worked out again
    await store.write(TRIAL_KEY, { ...part, bandsSince: '2026-10-22' })
    expect((await readTrialRecord(store, async () => SPY, NOW))?.bandsSince).toBeNull()
  })
  it('says it in one plain sentence, once there is enough to say', () => {
    expect(recordSentence({ live: { graded: 794, beat: 302, avgExcessPct: -1.3 } })).toBe('Record so far: 302 of 794 ideas beat the market by at least 1 point without hitting their loss limit.')
    expect(recordSentence({ live: { graded: 12, beat: 9, avgExcessPct: 1 } })).toBeNull()
    expect(recordSentence(null)).toBeNull()
  })
})

describe('the paper on the ideas', () => {
  const record = { live: { graded: 794, beat: 302, avgExcessPct: -1.3 } }
  const SO_FAR = 'Record so far: 302 of 794 ideas beat the market by at least 1 point without hitting their loss limit.'
  // the list of 24 December: IMB.L, MSTR, LYNX and QNT offered, six only watched
  const list = { date: '2026-12-24', board: [{}, {}, {}, {}, ...Array.from({ length: 6 }, () => ({ watchOnly: true }))] }
  it('counts what the app counts, and says plainly that none leads', () => {
    expect(ideasLine(list, '2026-12-24', '2026-12-24', false, record)).toBe(`4 ideas on trial today. None is strong enough to lead. ${SO_FAR}`)
    expect(ideasLine({ ...list, board: [{}] }, '2026-12-24', '2026-12-24', false, null)).toBe('1 idea on trial today. It is not strong enough to lead.')
    expect(ideasLine({ ...list, board: [{ watchOnly: true }] }, '2026-12-24', '2026-12-24', false, null)).toBe('No ideas on trial today.')
    expect(ideasLine(list, '2026-12-24', '2026-12-24', true, null)).toBe('4 ideas on trial today.')
  })
  it('names the day the list was made when markets are shut, and says when there is no list', () => {
    expect(ideasLine(list, '2026-12-26', '2026-12-24', false, null)).toBe("4 ideas still on trial, from Thursday's list. None is strong enough to lead.")
    expect(ideasLine(list, '2026-12-28', '2026-12-28', false, null)).toBe("Today's list of ideas was not ready when this report was made.")
    expect(ideasLine(null, '2026-12-28', '2026-12-28', false, null)).toBe("Today's list of ideas was not ready when this report was made.")
  })
  it('drops the running day count and keeps what else a sentence said', () => {
    // sentences the paper printed in December
    expect(dropDayCount('Today marks day seventy-nine of our running signal drought under a constructive green market regime. Tech led.')).toBe('Tech led.')
    expect(dropDayCount('UK stocks edge forward on day seventy-nine of our signal drought, with Communication Services (XLC) leading.\n\nSecond part at 3.2%.')).toBe('UK stocks edge forward, with Communication Services (XLC) leading.\n\nSecond part at 3.2%.')
    expect(dropDayCount('The red market persists, and today marks day 56 of our running signal drought as tech shares digest headlines.')).toBe('The red market persists as tech shares digest headlines.')
    expect(dropDayCount('Confidence grade: C-minus, reflecting a red market and an ongoing signal drought.')).toBe('Confidence grade: C-minus, reflecting a red market.')
    expect(dropDayCount('Day 12 of our signal drought continues as oil rose 3% to $70.5. Gold fell.')).toBe('Gold fell.')
    expect(dropDayCount('Farmers fear a dry spring. Prices rose 3.2% to $4.10.')).toBe('Farmers fear a dry spring. Prices rose 3.2% to $4.10.')
  })
})
