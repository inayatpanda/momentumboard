// Models put HTML into plain-text answers ("<i>…</i>" round the standfirst, "<br>"
// between channel notes). The paper escapes everything it prints, so the reader
// saw the codes themselves — on 59 of the first 64 weekday editions.

const TAG = 'i|b|em|strong|u|p|span|small'

/** A model-written field as plain text. Only the simple tags models actually
 * use are removed: "<5% of sales" is not a tag and stays. */
export function plainText(s: string): string {
  return s
    .replace(/(?:\s*<br\s*\/?>\s*)+/gi, m => ((m.match(/<br/gi) ?? []).length > 1 ? '\n\n' : ' '))
    .replace(new RegExp(`</?(?:${TAG})(?:\\s[^<>]*)?>`, 'gi'), '')
    .replace(/^[ \t]*\n+|\n+[ \t]*$/g, '')
}

/** Every string in a model-written structure, in place of the original. */
export function plainDeep<T>(v: T): T {
  if (typeof v === 'string') return plainText(v) as T
  if (Array.isArray(v)) return v.map(plainDeep) as T
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plainDeep(x)])) as T
  return v
}

/** The same codes in an edition that is already saved, where they were escaped
 * on the way in. Applied when it is SERVED; the stored record is not rewritten.
 * Nothing else changes: real elements, classes and section titles are untouched. */
export function cleanSavedHtml(html: string): string {
  return html
    .replace(/(?:\s*&lt;br\s*\/?&gt;\s*)+/gi, ' ')
    .replace(new RegExp(`&lt;/?(?:${TAG})&gt;`, 'gi'), '')
}
