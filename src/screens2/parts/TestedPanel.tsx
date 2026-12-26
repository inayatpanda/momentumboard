import { getOutlookTally, plainDate } from '../../lib/outlook'
import { useSlice } from '../../lib/useSlice'
import '../../styles/month.css'

/** What was tried on the past, in December 2026. The pass marks were written
 * down first for all but the last two. Each line is a result, not an opinion. */
const TESTED: [what: string, result: string][] = [
  ['Whether the market will be up or down next month', 'No better than a guess.'],
  ['A warning before a 5% fall', 'Slightly better than a guess. Not enough to use.'],
  ['Past winners, stocks near their high, calm stocks, last month’s losers', 'None stayed ahead of the market.'],
  ['Profit, cash, growth and low prices in company accounts', 'Only one stayed ahead of the market, profit backed by cash, and by too little to count on.'],
  ['Companies buying back their own shares', 'Ahead in one set of records, but the lead was gone once failed companies were counted.'],
  ['Directors buying their own shares', 'Behind the market.'],
  ['Following the first reaction to results', 'Behind the market.'],
  ['All of these together', 'Since 2019, behind the average company by 2% to 3% a year, and behind the S&P 500 by 4.5% to 6%.'],
  ['Betting against the weakest stocks', 'Lost money.'],
  ['Selling when the market falls below its 200-day average', 'Made 8.9% a year from 2019 to 2026, against 16.3% for staying in. The worst fall was smaller: 26% against 34%.'],
  ['What YouTube channels recommend', '126 ideas marked, and 44 in 100 were right.'],
  ['Wider loss limits on this app’s own ideas', 'Ideas to buy would have lost more.'],
]

/** WHAT THIS APP CAN TELL YOU, AND WHAT IT CANNOT, with its own running score. */
export function TestedPanel() {
  const { data: tally, error } = useSlice('outlook-record', getOutlookTally)
  const said = !tally ? (error ? 'It could not be loaded just now.' : 'Loading…')
    : !tally.since ? 'Nothing has been written down yet. Each week’s ranges are marked a month later.'
    : tally.n ? `Since ${plainDate(tally.since)}: ${tally.held.toLocaleString('en-GB')} of ${tally.n.toLocaleString('en-GB')} ranges held, which is ${Math.round((tally.held / tally.n) * 100)} in 100. ${tally.below} ended below and ${tally.above} above.${tally.lost ? ` ${tally.lost} could not be marked, because the stock had no prices left.` : ''}`
    : `Ranges have been written down every week since ${plainDate(tally.since)}. The first are marked on ${plainDate(tally.next ?? tally.since)}.`
  return (
    <section className="trial tested" aria-label="What was tested">
      <div>
        <h2>Which way a stock will go</h2>
        <p className="trial-verdict">Cannot be told.</p>
        <p>Twelve ideas were tested, most of them on 626 companies from the S&amp;P 500, with prices going back to 1998. For ten of them the pass marks were set first. None held up.</p>
        <details className="company-detail"><summary>See all twelve</summary>
          <dl className="tested-list">{TESTED.map(([what, result]) => <div key={what}><dt>{what}</dt><dd>{result}</dd></div>)}</dl>
        </details>
      </div>
      <div>
        <h2>How far it may move</h2>
        <p className="trial-verdict">Can be told, 8 times in 10.</p>
        <p>The month-ahead range held 79 times in 100 from 2019 to 2026, in months it had never seen. It did the same on 335 London and smaller US stocks it had never seen.</p>
        <p>It fails in groups. On one date in ten, fewer than 63 stocks in 100 stayed inside, and in its weakest year it held 74 times in 100.</p>
        <p><strong>Its own record.</strong> {said}</p>
      </div>
    </section>
  )
}
