import type { AppStore } from './storeProvider'
import { marketLight } from '../../../shared/setups'
import { completedSession } from '../../../shared/rvol'
import { isTradingDay } from '../../../shared/marketSessions'
import type { Candle, RegimeColor } from '../../../shared/types'

// ONE MARKET LIGHT. The app shows the light the engine worked out for its
// morning list; the paper, the alerts and the ask desk each used to work out a
// simpler one of their own, so the same morning could be green on one screen and
// amber on another. They all ask here now: the engine's own light when it has
// one for this session, and otherwise the same sum with the same inputs.

const VIX = '^VIX'
const STALE_BREADTH = 5 * 86_400

interface BoardLight { date?: string; generatedAt?: number; regime?: string; breadthPct?: number | null }
const isLight = (v: unknown): v is RegimeColor => v === 'green' || v === 'amber' || v === 'red'

/** `forTodaysPaper`: on a trading day only a list made today will do. Without it
 * the last list stands until the next one is made, so an alert cannot flip
 * twice overnight between two ways of working out the same thing. */
export async function currentLight(
  store: Pick<AppStore, 'read'>,
  spy: Candle[] | null | undefined,
  qqq: Candle[] | null | undefined,
  nowSec: number,
  opts: { forTodaysPaper?: boolean; candles?: (sym: string) => Promise<Candle[] | null> } = {},
): Promise<RegimeColor | 'unknown'> {
  const board = await store.read<BoardLight>('engine-board').catch(() => null)
  const today = new Date(nowSec * 1000).toISOString().slice(0, 10)
  const need = opts.forTodaysPaper && isTradingDay('US', today) ? today : completedSession('US', nowSec)
  if (board?.date && board.date >= need && isLight(board.regime)) return board.regime
  if (!spy || !qqq) return 'unknown'
  const candles = opts.candles ?? (async (s: string) => (await import('./marketCache')).cachedCandles(s))
  const vix = await candles(VIX).catch(() => null)
  const breadth = typeof board?.breadthPct === 'number' && nowSec - (board.generatedAt ?? 0) <= STALE_BREADTH ? board.breadthPct : null
  return marketLight(spy, qqq, breadth, vix?.at(-1)?.c ?? null)
}
