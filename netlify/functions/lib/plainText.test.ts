import { describe, expect, it } from 'vitest'
import { cleanSavedHtml, plainText } from './plainText'
import { buildNewspaperHtml, sanitizeComposed, SECTIONS, type ComposedReport } from './newspaper'
import { routeReport } from '../report.mts'

// real text, 24 December and 13 November 2026 editions
const STANDFIRST = '<i>Global equity benchmarks retain positive momentum as a green market regime takes hold.</i>'
const CHANNELS = "<br><b>YouTube Channels:</b><br>On 'Stocks with Josh', the focus was dividends.<br><br>'Alpha Trends' covered Nvidia."

const report = (over: Partial<ComposedReport> = {}): ComposedReport => ({
  headline: '<b>Calm close</b>', standfirst: STANDFIRST, lead: '<p>One.</p>\n\nTwo <em>now</em>.', tape: 't', ideas: [], shortDesk: 's', rotation: 'r', crypto: 'c',
  channels: CHANNELS, editorial: 'e', honestClose: 'h', regime: 'green', fedStance: 'neutral', macroNotes: [], ...over,
})

describe('formatting codes in model text', () => {
  it('asks for a plain standfirst', () => {
    const lead = SECTIONS.find(s => s.key === 'lead')!.brief
    expect(lead).not.toContain('italic standfirst')
    expect(lead).toContain('never write HTML tags')
  })
  it('never reaches the page, whether or not the field was sanitised first', () => {
    for (const r of [report(), sanitizeComposed(report())!]) {
      const html = buildNewspaperHtml(r, 'Thursday 24 December 2026')
      expect(html).not.toMatch(/&lt;\/?(i|b|br|em|p)\b/)
      expect(html).toContain('<p class="standfirst">Global equity benchmarks retain')
      expect(html).toContain('<h2>Calm close</h2>')
      expect(html).toContain('Two now.')
    }
  })
  it('reaches nested fields too', () => {
    const r = sanitizeComposed(report({ ideas: [{ ticker: 'X', side: 'long', playbook: 'R', caseText: 'a <strong>case</strong>', reasons: ['<i>one</i>'], entry: '1', invalidation: '1', target: '1', conviction: 'C' }] }))!
    expect(r.ideas[0].caseText).toBe('a case')
    expect(r.ideas[0].reasons).toEqual(['one'])
  })
  it('leaves ordinary comparisons alone', () => {
    expect(plainText('margins <5% and P/E > 20')).toBe('margins <5% and P/E > 20')
  })
})

describe('editions already saved', () => {
  const saved = '<div class="lead"><h2>H</h2><p class="standfirst">&lt;i&gt;Quiet day.&lt;/i&gt;</p></div><section class="dept"><h2>The Channels</h2><p>&lt;br&gt;&lt;b&gt;YouTube:&lt;/b&gt; AT&amp;T &lt;5%</p></section>'
  const want = '<div class="lead"><h2>H</h2><p class="standfirst">Quiet day.</p></div><section class="dept"><h2>The Channels</h2><p> YouTube: AT&amp;T &lt;5%</p></section>'
  it('is cleaned without touching elements, classes or titles', () => expect(cleanSavedHtml(saved)).toBe(want))
  it('is cleaned in every way of asking for it, and the record itself is not rewritten', async () => {
    const seed: Record<string, unknown> = { 'report:2026-12-24': { html: saved, at: 1 }, 'morning-report': { html: saved, at: 1 } }
    const store = { read: async <T,>(k: string) => (seed[k] ?? null) as T | null, write: async (k: string, v: unknown) => void (seed[k] = v) }
    for (const q of ['?date=2026-12-24&format=json', '?date=2026-12-24', '?date=2026-12-24&download', '?format=json', '']) {
      const body = await (await routeReport('GET', new Headers(), null, {}, store, (async () => true) as never, new URL(`https://x/report${q}`))).text()
      expect(body, q).toContain('Quiet day.')
      expect(body, q).not.toContain('&lt;i&gt;')
    }
    expect((seed['report:2026-12-24'] as { html: string }).html).toBe(saved)
  })
})
