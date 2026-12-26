import { describe, expect, it } from 'vitest'
import { calmTitle, readLead } from './reportLead'

const page = `<div class="edition">LONDON · Regime: <b>GREEN</b> · THE SWEEP</div>
<section class="lead"><h2>NVIDIA LIFTS US SHARES AS OIL SLIPS</h2><p class="standfirst">&lt;i&gt;Shares rose.&lt;/i&gt; — Weekend edition.</p><p>Shares of Nvidia rose. Crude oil slips again, while US shares gain.</p></section>`

describe('the front of the morning report', () => {
  it('reads the headline, the first line and the market light', () => {
    expect(readLead(page)).toEqual({ title: 'Nvidia lifts US shares as oil slips', stand: 'Shares rose.', regime: 'green' })
  })
  it('leaves a headline that is already in ordinary letters alone', () => expect(calmTitle('Oil slips', 'OIL')).toBe('Oil slips'))
  it('gives nothing for a page without a lead', () => expect(readLead('<p>empty</p>')).toBeNull())
})
