// The month ahead, worked out again once New York has closed, so that evenings
// and weekends read the latest close and not the one before it. It reads prices
// and results days and writes its own three records: no ideas, no messages, no
// newspaper, no trades.
import { configureStoreForScript } from '../lib/configureStore'
import { cachedCandles } from '../../netlify/functions/lib/marketCache'
import { refreshOutlook } from '../../netlify/functions/lib/outlook'
import { appStore } from '../../netlify/functions/lib/storeProvider'

await configureStoreForScript()
console.log('OUTLOOK:', await refreshOutlook(appStore, cachedCandles, Math.floor(Date.now() / 1000)))
