import { acquireLease, releaseLease, type AppStore } from './storeProvider'
import { registerSocialClaims, type SocialOutcomeRecord } from '../../../shared/engine/socialOutcomes'
import type { VideoExtract } from './videoTrends'

export const SOCIAL_LEDGER_KEY = 'social-outcomes:v1'
/** The outcome ledger is independent of the rolling video display. No pending
 * record is evicted by age, feed length or a failed market-data request. */
export async function updateSocialLedger(store: AppStore, update: (rows: SocialOutcomeRecord[]) => SocialOutcomeRecord[]): Promise<SocialOutcomeRecord[]> {
  const key = 'lease:social-outcomes'
  const token = await acquireLease(store, key, Math.floor(Date.now() / 1000), 90)
  if (!token) throw new Error('social-ledger-busy')
  try {
    const rows = await store.read<SocialOutcomeRecord[]>(SOCIAL_LEDGER_KEY) ?? []
    const next = update(rows)
    await store.write(SOCIAL_LEDGER_KEY, next)
    return next
  } finally { await releaseLease(store, key, token) }
}
/** Called only after publication succeeds. If recovery finds published evidence
 * but no ledger entry, begin tracking NOW instead of backdating a missed write.
 * Existing ids preserve their original confirmed capture time. */
export const registerExtractOutcomes = (store: AppStore, extract: VideoExtract) =>
  updateSocialLedger(store, rows => registerSocialClaims(rows, { ...extract, at: Math.max(extract.at, Math.floor(Date.now() / 1000)) }))

/** Put published claims that never reached the ledger into it. The worker that
 * reads the videos now published without registering from 20 October, so 104
 * eligible claims were sitting in the feed untracked.
 *
 * EVERY eligible claim still held is taken, in the order it was published, and
 * each keeps the time it reached the app (`extract.at`), so its entry is the
 * first open after that. Nothing is chosen by how it turned out. Safe to repeat:
 * a claim already tracked is left alone, and with nothing new nothing is written. */
export async function catchUpSocialClaims(store: AppStore, nowSec: number, limit = 150): Promise<number> {
  const extracts = (await store.read<VideoExtract[]>('video-extracts') ?? [])
    .filter(e => e?.claims?.length && Number.isFinite(e.at) && e.at <= nowSec)
    .sort((a, b) => a.at - b.at)
  const known = await store.read<SocialOutcomeRecord[]>(SOCIAL_LEDGER_KEY) ?? []
  const add = (rows: SocialOutcomeRecord[]) => {
    let next = rows
    for (const extract of extracts) {
      if (next.length - rows.length >= limit) break
      next = registerSocialClaims(next, extract)
    }
    return next
  }
  if (add(known).length === known.length) return 0
  let before = 0
  const after = await updateSocialLedger(store, rows => { before = rows.length; return add(rows) })
  return after.length - before
}
