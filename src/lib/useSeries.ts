// The price history of a whole list, one shared `candles:SYM:3mo` record each:
// the same records the Stocks rows and the stock page read, so nothing is
// fetched twice. Saved prices paint first and fresh ones replace them.

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Candle } from '../../shared/types'
import { getCandles } from './api'
import { readSlice, revalidate, sliceEvents } from './store'

type Payload = Awaited<ReturnType<typeof getCandles>>
const AT_ONCE = 6

export function useSeries(symbols: readonly string[], range = '3mo') {
  const joined = [...new Set(symbols)].join(',')
  const [series, setSeries] = useState<Record<string, Candle[]>>({})
  const [failed, setFailed] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const run = useRef(0), loading = useRef(false)
  const load = useCallback(async (force: boolean) => {
    const mine = ++run.current, list = joined ? joined.split(',') : [], bad: string[] = []
    const put = (sym: string, p: Payload | null | undefined) => { if (run.current === mine && p?.candles?.length) setSeries(s => (s[sym] === p.candles ? s : { ...s, [sym]: p.candles })) }
    setBusy(true); loading.current = true
    await Promise.all(list.map(async sym => put(sym, (await readSlice<Payload>(`candles:${sym}:${range}`).catch(() => null))?.data)))
    let next = 0
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, list.length) }, async () => {
      while (next < list.length && run.current === mine) {
        const sym = list[next++]
        const got = await revalidate(`candles:${sym}:${range}`, () => getCandles(sym, range), { force }).catch(() => null)
        put(sym, got)
        // no prices is an answer too, told as it arrives so nobody waits for it
        if (!got?.candles?.length) { bad.push(sym); if (run.current === mine) setFailed(f => (f.includes(sym) ? f : [...f, sym])) }
      }
    }))
    if (run.current === mine) { setFailed(bad); setBusy(false); loading.current = false }
  }, [joined, range])
  useEffect(() => {
    void load(false)
    const onWrite = (e: Event) => {
      if (loading.current) return // our own writes
      const { key, kind } = (e as CustomEvent<{ key: string; kind: string }>).detail
      const sym = joined.split(',').find(s => key === `candles:${s}:${range}`)
      if (sym && kind === 'write') void readSlice<Payload>(key).then(r => { if (r?.data?.candles?.length) setSeries(s => (s[sym] === r.data.candles ? s : { ...s, [sym]: r.data.candles })) }).catch(() => {})
    }
    const onSeen = () => { if (document.visibilityState === 'visible') void load(false) }
    sliceEvents.addEventListener('slice', onWrite)
    document.addEventListener('visibilitychange', onSeen)
    return () => { run.current++; sliceEvents.removeEventListener('slice', onWrite); document.removeEventListener('visibilitychange', onSeen) }
  }, [load, joined, range])
  return { series, failed, busy, refresh: useCallback(() => void load(true), [load]) }
}
