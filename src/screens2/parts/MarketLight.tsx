import type { BoardBlob } from '../../lib/apiViews'

const LIGHT: Record<string, { name: string; says: string }> = {
  green: { name: 'Green', says: 'the trend is up' },
  amber: { name: 'Amber', says: 'the trend is mixed' },
  red: { name: 'Red', says: 'the trend is down' },
}

/** The app's one market light, with the two readings beside it. It says what
 * the trend IS; it has never been able to say what comes next. */
export function MarketLight({ blob }: { blob: BoardBlob | null }) {
  const light = LIGHT[blob?.regime ?? '']
  if (!blob || !light) return null
  return (
    <div className="mlight" role="group" aria-label="Market light">
      <p><i className={`mlight-dot ${blob.regime}`} aria-hidden="true" /><strong>{light.name}: {light.says}.</strong> This describes the market now. It is not a forecast.</p>
      {(blob.worldTape || blob.newsTone) && <dl>
        {blob.worldTape && <div><dt>World markets</dt><dd>{blob.worldTape.tone}</dd></div>}
        {blob.newsTone && <div><dt>News tone</dt><dd>{blob.newsTone.label}</dd></div>}
      </dl>}
    </div>
  )
}
