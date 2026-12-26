// MarkdownLite (visibility wave, 2026-08-17) — the smallest honest renderer
// for the ONE markdown dialect the desk's LLM writers actually emit: bold
// spans and numbered / dashed line breaks. Nothing else.
//
// WHY NOT A LIBRARY. Every markdown package on npm parses far more than the
// engine ever writes (tables, links, raw HTML passthrough) and the ones that
// are small enough to justify hand back an HTML string, which would have to
// reach the DOM through dangerouslySetInnerHTML — an injection door opened for
// prose that is, by construction, model output. This builds React NODES: every
// character of the source ends up inside a text node React escapes, so the
// worst a hostile assessment can do is render its own angle brackets.
//
// WHAT COUNTS AS A BREAK, and why those two only:
//   `1. ` … `12. `  a numbered step, when the digits start a word (preceded by
//                   whitespace or the string start, so "2026." and "$82.95"
//                   are never mistaken for one)
//   ` - `           a dashed bullet. The desk's own prose uses the EM dash
//                   (—) throughout, never a spaced hyphen, so this marker
//                   cannot collide with a sentence the engine wrote.
// Real newlines break too; HTML collapses them, which is exactly why an
// assessment written as a numbered list arrived on screen as one paragraph.

export interface MdBlock {
  kind: 'para' | 'bullet' | 'number' | 'head' | 'table'
  /** the printed marker for a numbered step ("2."), null for anything else */
  marker: string | null
  text: string
  /** a table's rows, the first being its heading row */
  rows?: string[][]
}

/** `(?:^|\s)` is load-bearing: it forces the digits to START a word. Without
 * it "2026. Traders" matches as step 26 and the sentence loses its year. */
const MARKER_RE = /(?:^|\s)(?:(\d{1,2})\.|-)\s+/g

/** The writers now and then send a table, a `##` heading, a keycap number or a
 * backslash before a star. All of them used to reach the reader as raw marks. */
const KEYCAP_RE = /(\d)\uFE0F?\u20E3\s*/g
const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
const isRow = (line: string) => /^\|.*\|$/.test(line.trim())

export function splitBlocks(raw: string): MdBlock[] {
  const out: MdBlock[] = []
  for (const source of String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')) {
    const line = source.replace(KEYCAP_RE, '').replace(/\\([*_|#])/g, '$1')
    if (!line.trim() || /^\s*([-*_])\1{2,}\s*$/.test(line)) continue
    if (isRow(line)) {
      const row = cells(line)
      if (row.every(c => /^:?-+:?$/.test(c))) continue
      const last = out[out.length - 1]
      if (last?.kind === 'table') last.rows!.push(row)
      else out.push({ kind: 'table', marker: null, text: '', rows: [row] })
      continue
    }
    const head = /^\s*(?:#{1,6}\s+(.+)|\*\*(?:\d{1,2}\.\s*)?([^*]{3,80})\*\*:?\s*)$/.exec(line)
    if (head) { out.push({ kind: 'head', marker: null, text: (head[1] ?? head[2]).replace(/\*\*/g, '').replace(/^\d{1,2}\.\s+/, '').trim() }); continue }
    MARKER_RE.lastIndex = 0
    let cursor = 0
    let pending: { kind: MdBlock['kind']; marker: string | null } = { kind: 'para', marker: null }
    let m: RegExpExecArray | null
    while ((m = MARKER_RE.exec(line)) !== null) {
      const before = line.slice(cursor, m.index).trim()
      if (before) out.push({ ...pending, text: before })
      pending = m[1] ? { kind: 'number', marker: `${m[1]}.` } : { kind: 'bullet', marker: null }
      cursor = MARKER_RE.lastIndex
    }
    const tail = line.slice(cursor).trim()
    if (tail) out.push({ ...pending, text: tail })
  }
  return out
}

export interface MdPart {
  bold: boolean
  text: string
}

/** `**bold**` only. */
export function inlineParts(text: string): MdPart[] {
  const parts: MdPart[] = []
  const re = /\*\*([^*]+?)\*\*/g
  let cursor = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text)) !== null) {
    if (m.index > cursor) parts.push({ bold: false, text: text.slice(cursor, m.index) })
    parts.push({ bold: true, text: m[1] })
    cursor = re.lastIndex
  }
  // a star pair the writer never closed is dropped, not shown
  if (cursor < text.length) parts.push({ bold: false, text: text.slice(cursor).replace(/\*\*/g, '') })
  return parts
}

const Inline = ({ text }: { text: string }) => <>{inlineParts(text).map((p, j) => (p.bold ? <strong key={j}>{p.text}</strong> : <span key={j}>{p.text}</span>))}</>

/** A heading shouted in capitals is set as a sentence; one with any small
 * letters is left as it was written. */
const sentence = (t: string) => (/[a-z]/.test(t) ? t : t.charAt(0) + t.slice(1).toLowerCase())

export function MarkdownLite({ text, className }: { text: string; className?: string }) {
  const blocks = splitBlocks(text)
  if (blocks.length === 0) return null
  return (
    <div className={`md-lite${className ? ` ${className}` : ''}`}>
      {blocks.map((b, i) => b.kind === 'table' ? (
        <div className="md-lite-table" key={i}><table>
          <thead><tr>{b.rows![0].map((c, j) => <th key={j}><Inline text={c} /></th>)}</tr></thead>
          <tbody>{b.rows!.slice(1).map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}><Inline text={c} /></td>)}</tr>)}</tbody>
        </table></div>
      ) : b.kind === 'head' ? <h3 className="md-lite-head" key={i}>{sentence(b.text)}</h3> : (
        <p className={`md-lite-line md-lite-${b.kind}`} key={i}>
          {b.marker && (
            <span className="num md-lite-marker" aria-hidden="true">
              {b.marker}
            </span>
          )}
          {b.kind === 'bullet' && (
            <span className="md-lite-marker" aria-hidden="true">
              ·
            </span>
          )}
          <Inline text={b.text} />
        </p>
      ))}
    </div>
  )
}
