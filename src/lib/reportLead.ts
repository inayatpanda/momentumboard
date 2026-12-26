/** The front of the morning report, lifted out of its page for a short preview. */
export interface ReportLead { title: string; stand: string; regime: string | null }

const TAGS = /<\/?(i|b|em|strong|u|mark|small)>/gi
const KEEP = /^(US|UK|EU|AI|GDP|CPI|ECB|FED|ETF|IPO|S&P|FTSE|NASDAQ|OPEC|[A-Z]{1,3}\d)$/

/** The headline is set in capitals; put it into ordinary letters, each word as
 * the report itself writes it further down. */
export function calmTitle(title: string, body: string): string {
  if (title !== title.toUpperCase()) return title
  const seen = new Map<string, Map<string, number>>()
  for (const w of body.match(/[A-Za-z][A-Za-z&'’]*/g) ?? []) { const k = w.toUpperCase(), m = seen.get(k) ?? new Map<string, number>(); m.set(w, (m.get(w) ?? 0) + 1); seen.set(k, m) }
  const out = title.replace(/[A-Z][A-Z&'’]*/g, w => {
    if (KEEP.test(w)) return w
    const m = seen.get(w), low = w.toLowerCase()
    if (!m || m.has(low)) return low
    return [...m].sort((a, b) => b[1] - a[1])[0][0]
  })
  return out.charAt(0).toUpperCase() + out.slice(1)
}

export function readLead(html: string): ReportLead | null {
  const doc = new DOMParser().parseFromString(html, 'text/html'), lead = doc.querySelector('.lead')
  const raw = lead?.querySelector('h2')?.textContent?.trim()
  if (!raw) return null
  const stand = (lead!.querySelector('.standfirst')?.textContent ?? '').replace(TAGS, '').replace(/\s+/g, ' ').trim()
  const body = [stand, ...[...lead!.querySelectorAll('p')].map(p => p.textContent ?? ''), ...[...doc.querySelectorAll('section p')].slice(0, 30).map(p => p.textContent ?? '')].join(' ')
  const regime = /Regime:\s*([A-Za-z]+)/i.exec(doc.querySelector('.edition')?.textContent ?? '')?.[1]?.toLowerCase() ?? null
  return { title: calmTitle(raw, body), stand: stand.split(' — ')[0], regime }
}
