import { describe, expect, it } from 'vitest'
import { PAPER_EXTRAS, paperCss, restyleEdition } from './paperStyle'

const OLD = `<!doctype html><html><head><style>
:root{color-scheme:light}
.masthead{text-align:center}.standfirst{font-style:italic}.edition b{color:#0c7a55}
</style></head><body><div class="sheet"><div class="masthead"><h1>THE STREET SIGNAL</h1><div class="edition">London · Monday · Regime: <b>AMBER</b> · The Morning Sweep</div></div>
<div class="lead"><h2>OIL SLIPS</h2><p class="standfirst">Quiet.</p></div><section class="dept"><h2>The Tape</h2><p>Text.</p></section></div></body></html>`
const body = (html: string) => html.slice(html.indexOf('</head>'))

describe('the paper\'s look', () => {
  it('changes the style of a saved edition and not one character of its page', () => {
    const now = restyleEdition(OLD)
    expect(body(now)).toBe(body(OLD))
    expect(now).toContain('/*edition-2*/')
    expect(now).not.toContain('font-style:italic}.edition')
    expect(now).toContain('color:#8d5200') // amber, read from the page itself
  })
  it('is applied once, however often a page is served', () => {
    const once = restyleEdition(OLD)
    expect(restyleEdition(once)).toBe(once)
  })
  it('leaves alone any page that is not one of our editions', () => {
    const other = '<html><head><style>body{margin:0}</style></head><body>Not ready yet</body></html>'
    expect(restyleEdition(other)).toBe(other)
    expect(restyleEdition('<p>no style</p>')).toBe('<p>no style</p>')
  })
  it('stays readable in an email: short blocks, and nothing a mail program refuses in the first', () => {
    expect(paperCss('green').length).toBeLessThan(8_192)
    expect(PAPER_EXTRAS.length).toBeLessThan(8_192)
    expect(paperCss('green')).not.toMatch(/url\(|data:|@font-face/)
    expect(paperCss('green')).toMatch(/\.masthead\{[^}]*color:#fff;background-color:#231a58/) // white title, always on night
  })
})
