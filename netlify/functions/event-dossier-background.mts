import { appStore as blobAppStore } from './lib/storeProvider'
import { authenticate } from './lib/auth'
import { fetchYahooChart } from './lib/yahoo'
import { MACRO_ASSETS, shockAnalogues, type MacroEvent } from './lib/macroEvents'
import { assembleAssessment, causePrompt, checkedCause, fetchEventHeadlines, type Dossier } from './lib/eventDossier'
import { callLlm } from './ai-insights.mts'
import { sendTelegram } from './lib/telegram'

// Background (15-min budget): when the sentinel detects a macro shock or an
// unsustainable stretch, this writes the event up — what was measured, what
// followed similar moves, and the reason ONLY when a real headline gives one —
// then pings Telegram and stores it for the Research screen. The rules on what
// it may say are in lib/eventDossier.ts.

export default async (req: Request) => {
  const auth = await authenticate(req.headers, { APP_TOKEN: process.env.APP_TOKEN }, blobAppStore)
  if (auth?.level !== 'admin') return new Response('admin-only', { status: 401 })

  const event = (await req.json()) as MacroEvent
  const asset = MACRO_ASSETS.find(a => a.sym === event.sym)
  if (!asset) return new Response('unknown-asset', { status: 400 })

  const nowSec = Math.floor(Date.now() / 1000)
  try {
    const { candles, quote } = await fetchYahooChart(asset.sym, '5y')
    const analogues = event.kind === 'shock' ? shockAnalogues(candles, event.movePct, event.dir) : null
    const sources = await fetchEventHeadlines(asset, nowSec).catch(() => [])

    let cause: string | null = null
    if (sources.length) {
      try {
        const { text } = await callLlm(causePrompt(asset, event, sources), { GEMINI_API_KEY: process.env.GEMINI_API_KEY, GOOGLE_GEMINI_BASE_URL: process.env.GOOGLE_GEMINI_BASE_URL, GROQ_API_KEY: process.env.GROQ_API_KEY })
        cause = checkedCause(text, asset, sources, event.kind === 'shock' ? [event.movePct, quote.price] : [quote.price])
      } catch (e) {
        console.warn('EVENT: no model answered; the measurements stand on their own', e)
      }
    }

    const facts = { ...event, price: quote.price, analogues }
    const dossier: Dossier = { ...facts, assessment: assembleAssessment(facts, asset, cause, sources), cause, sources, verified: true, at: nowSec }
    const dossiers = (await blobAppStore.read<unknown[]>('event-dossiers')) ?? []
    dossiers.push(dossier)
    await blobAppStore.write('event-dossiers', dossiers.slice(-10))

    if (process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID) {
      const headline = event.kind === 'shock' ? `⚡ ${asset.name} ${event.movePct > 0 ? '+' : ''}${event.movePct}%` : `🎈 ${asset.name} is unusually ${event.dir === 'up' ? 'high' : 'low'}`
      // the same checked text, without the bold marks Telegram would print as stars
      await sendTelegram(process.env.TELEGRAM_BOT_TOKEN, process.env.TELEGRAM_CHAT_ID, `${headline}\n\n${dossier.assessment.replace(/\*\*/g, '')}`.slice(0, 1500)).catch(() => {})
    }
    return new Response('ok')
  } catch (e) {
    return new Response(String(e), { status: 502 })
  }
}
