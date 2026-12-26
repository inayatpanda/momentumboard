// THE PAPER'S LOOK, in one place: how the report is set, and nothing about what
// it says. The page's structure (its sections, classes and title order) is read
// by another app and by our own PDF maker, so a new look may only ever change
// this file. Saved editions get it too, when they are served: the stored copy
// keeps the style it was printed with.
//
// It is still paper: one cream page in both themes, like the app by day. The
// strip under the title is the app's own skyline over the water.

import { CANONICAL_SITE } from './site'

/** Marks a page that already wears this look. */
const MARK = '/*edition-2*/'

const INK = '#12303c', SOFT = '#44606b', LINE = '#dccfae', UP = '#0d6b43', DOWN = '#b0301f', BAY = '#0a6478'
export const REGIME_COLOR: Record<string, string> = { green: UP, amber: '#8d5200', red: DOWN }

const towers = [[8, 20], [34, 34], [62, 26], [92, 48], [124, 38], [156, 62], [190, 44], [222, 74], [256, 52], [288, 66], [322, 40], [354, 56], [386, 30], [416, 46], [448, 24], [478, 34], [508, 18]]
const building = ([x, h]: number[], i: number) => {
  const w = 22, top = 80 - h, lights: string[] = []
  for (let y = top + 7, r = 0; y < 74; y += 9, r++) for (let c = 0; c < 3; c++) if ((i * 5 + r * 3 + c * 7) % 4) lights.push(`M${x + 4 + c * 5.5} ${y}h3v4h-3z`)
  return `<path d='M${x} 80V${top}h${w}V80z' fill='%23${['0f4a63', '15586f', '0b3d54'][i % 3]}'/><path d='${lights.join('')}' fill='%23ffe2a0'/><path d='M${x + 2} 87h${w - 4}v${Math.round(h * 0.42)}h-${w - 4}z' fill='%231d7389' opacity='.45'/>`
}
const SKYLINE = `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 540 124' preserveAspectRatio='xMidYMax slice'><path d='M0 84h540v40H0z' fill='%2312586e'/>${towers.map(building).join('')}<path d='M0 80h540v5H0z' fill='%23072c3f'/></svg>")`

/** Every size the page sets for itself, line by line, under 13px. */
const TINY = ['9.5', '10', '10.5', '11', '11.5', '12', '12.5'].map(s => `.sheet [style*="font-size:${s}px"]`).join(',')

/** What only a browser can use: the two typefaces and the drawn skyline. Kept in
 * a block of its own because the paper is also emailed, and a mail program that
 * refuses a picture or a long block drops the whole block it is in. */
export const PAPER_EXTRAS = `
@font-face{font-family:Archivo;src:url(${CANONICAL_SITE}/fonts/archivo-var.woff2) format('woff2');font-weight:100 900;font-stretch:62% 125%;font-display:swap}
@font-face{font-family:Fraunces;src:url(${CANONICAL_SITE}/fonts/fraunces-var.woff2) format('woff2');font-weight:100 900;font-display:swap}
.masthead{padding-bottom:132px!important;background:${SKYLINE} center bottom/auto 124px repeat-x,linear-gradient(#231a58,#6a3a86 52%,#e58a72)!important}
`

export function paperCss(regime: string): string {
  return `${MARK}
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#fbf3e1;color:${INK};font:17px/1.6 Archivo,'Helvetica Neue',Arial,sans-serif;overflow-x:hidden}
.sheet{max-width:1320px;margin:0 auto;padding:0 20px 56px}
.sheet>.rule{display:none}
a{color:${BAY}}
.masthead{margin:0 -20px;padding:26px 20px;color:#fff;background-color:#231a58}
@media(min-width:700px){.masthead{margin:0 calc((100% - 100vw)/2);padding-left:max(20px,calc(50vw - 640px));padding-right:max(20px,calc(50vw - 640px))}}
.masthead h1{margin:0;font:700 clamp(32px,8.4vw,60px)/1 Fraunces,Georgia,serif;letter-spacing:-.02em}
.edition{margin-top:10px;font-size:15px;color:#fff}
.edition b{display:inline-block;padding:1px 9px;border-radius:6px;background:#fffaf0;color:${REGIME_COLOR[regime] ?? INK};font-weight:700}
.wisdom{margin-top:12px;max-width:60ch;font-size:15.5px;color:#fff}
.wisdom span{white-space:nowrap}
.notice{margin:14px 0 0;font-size:14.5px;color:${SOFT}}
.lead{padding:30px 0 14px}
.lead h2{margin:0 0 14px;font:640 clamp(27px,4.2vw,42px)/1.1 Fraunces,Georgia,serif;letter-spacing:-.018em;max-width:24ch;text-wrap:balance}
.standfirst{margin:0 0 16px;font-size:clamp(18px,2.4vw,22px);line-height:1.45;color:${INK};max-width:64ch}
.byline{margin:0 0 18px;font-size:14.5px;color:${SOFT}}
.lead p{max-width:72ch}
@media(min-width:1000px){.lead{column-count:2;column-gap:52px}.lead .byline+p{break-before:column;margin-top:6px}.signalbox .sigthesis{column-count:2;column-gap:44px;max-width:none}.dept>figure{float:left;margin:0 52px 0 0!important}.dept>figure+div{overflow:hidden}.idea p,.idea div{max-width:none}}
.cols{column-gap:52px}
@media(min-width:800px){.cols{column-count:2}}
.dept{break-inside:avoid;padding-bottom:30px}
.dept.wide{column-span:all}
.dept h2{margin:0 0 12px;padding-top:14px;border-top:2px solid ${INK};font:680 23px/1.15 Archivo,'Helvetica Neue',Arial,sans-serif;font-stretch:88%;letter-spacing:-.01em;text-wrap:balance}
.dept p{margin:0 0 12px;max-width:72ch}
.subhead{margin:18px 0 4px;font-size:18px;line-height:1.3}
.etf,.subtle{color:${SOFT};font-weight:400;font-size:14px}
.pull{column-span:all;margin:30px 0;padding:4px 0 4px 20px;border-left:5px solid #e58a72;font:500 clamp(22px,3.4vw,32px)/1.3 Fraunces,Georgia,serif;max-width:34ch;text-wrap:balance}
table{width:100%;border-collapse:collapse;margin:4px 0 10px;font-size:15.5px}
th{padding:8px 12px 8px 0;border-bottom:2px solid ${LINE};text-align:left;font-size:14px;font-weight:650;color:${SOFT}}
td{padding:9px 12px 9px 0;border-bottom:1px solid ${LINE};vertical-align:middle}
.heatcap,.glance figcaption,figcaption{margin:4px 0 8px;font-size:14.5px;color:${SOFT}}
.glance{display:flex;flex-wrap:wrap;gap:26px;align-items:flex-start}
figure{margin:0}
.foot{margin:8px 0 0;font-size:14.5px;color:${SOFT}}
.tk{font-weight:700;overflow-wrap:break-word}
.num{font-variant-numeric:tabular-nums;white-space:nowrap}
.up{color:${UP}}.dn,.short{color:${DOWN}}.short{font-size:13px}
.reasons{margin-top:6px;font-size:15px}
.chip{padding:1px 7px;border:1px solid ${LINE};border-radius:6px;font-size:13px;color:${SOFT}}
.chip.hi{color:${DOWN};border-color:${DOWN}}
.ideas-wrap{margin:2px 0 6px}
.idea:last-child{border-bottom:0!important}
.idea[data-strong="1"]{padding-left:14px!important;padding-right:14px!important;border-radius:10px;background:#e9f0dd}
.editorial{padding:20px;border-radius:14px;background:#f1e6cd}
.editorial p:last-child{margin-bottom:0}
.signalbox{margin:8px 0 34px;padding:20px!important;border-radius:14px;background:#e9f0dd}
.signalbox.none{background:#f1e6cd}
.signalbox h2{padding-top:0;border-top:0}
.signalbox p:last-child{margin-bottom:0}
.sigrow{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 14px}
.sigtk{font-size:30px;font-weight:740;font-stretch:88%}
.signame{font-size:17px;color:${SOFT}}
.sigmove{margin-left:auto;font-weight:700;color:${UP};font-variant-numeric:tabular-nums}
.sigthesis{margin:8px 0;font-size:18px}
table.evidence td:first-child{width:100px;white-space:nowrap;color:${SOFT}}
.sigaction{margin:8px 0 0}
footer{margin-top:40px;padding-top:14px;border-top:2px solid ${INK};font-size:14.5px;color:${SOFT}}
.sheet svg text{font-family:Archivo,'Helvetica Neue',Arial,sans-serif}
.sheet [style*="letter-spacing"]{letter-spacing:0!important}
.sheet [style*="color:#6b6257"]{color:${SOFT}!important}
${TINY}{font-size:13.5px!important}
.email-only{display:none}
@media(max-width:600px){body{font-size:16.5px}td,th{padding-right:9px}th{font-size:13px}.dept table{display:block;overflow-x:auto;-webkit-overflow-scrolling:touch}.idea table tr,.heatcap+table tr{display:flex;flex-wrap:wrap}.idea table td{flex:1 1 44%;border:0!important}.heatcap+table td{flex:1 0 30%;width:auto!important}.masthead{padding-top:20px}}
@media print{body{background:#fff}.sheet{max-width:none}}
`
}

/** Put this look on an edition printed before it. Only the paper's own style
 * block is replaced; a page that is not one of ours is returned untouched. */
export function restyleEdition(html: string): string {
  const open = html.indexOf('<style>'), close = html.indexOf('</style>', open)
  if (open < 0 || close < 0) return html
  const css = html.slice(open + 7, close)
  if (css.includes(MARK) || !css.includes('.masthead') || !css.includes('.standfirst')) return html
  const regime = /class="edition">[^<]*Regime:\s*<b>([A-Za-z]+)</.exec(html)?.[1]?.toLowerCase() ?? ''
  return html.slice(0, open + 7) + paperCss(regime) + '</style>\n<style>' + PAPER_EXTRAS + html.slice(close)
}
