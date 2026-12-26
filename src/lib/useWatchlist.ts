import { useEffect, useState } from 'react'
import { db, type WatchItem } from './db'

/** The reader's own list, kept in step with changes made on any screen. A first
 * launch can seed the starter list after this has read, so an empty answer is
 * asked for once more. */
export function useWatchlist(): { items: WatchItem[]; loaded: boolean } {
  const [items, setItems] = useState<WatchItem[]>([])
  const [loaded, setLoaded] = useState(false)
  useEffect(() => {
    let alive = true, retry: ReturnType<typeof setTimeout> | undefined
    const read = () => db.watchlist.toArray().then(list => { if (alive) { setItems(list); setLoaded(true) } return list })
    void read().then(list => { if (!list.length && alive) retry = setTimeout(read, 1500) }).catch(() => { if (alive) setLoaded(true) })
    window.addEventListener('mb-watchlist-changed', read)
    return () => { alive = false; clearTimeout(retry); window.removeEventListener('mb-watchlist-changed', read) }
  }, [])
  return { items, loaded }
}
