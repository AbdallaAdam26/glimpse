import type { BlockContext } from '../editor/blockContext'
import { editorialGuide } from './editorialGuide'
import './editorial.css'

type Props = {
  block: BlockContext
  path: string
  text: string
  jump: (line: number) => void
  expiryLines?: number[]
  compact?: boolean
}

export function Editorial({ block, jump, expiryLines, compact }: Props) {
  const { title, intro, steps, timeline, branches } = editorialGuide(block, expiryLines)
  return <div className="editorial" data-compact={compact || undefined}>
    {!compact && title && <h3>{title}</h3>}
    <p className={!block.summary ? 'inspector-fallback' : undefined}>{intro}</p>
    {!compact && !!steps?.length && <>
      <h4>{branches ? 'Possible outcomes' : 'How it works'}</h4>
      <ol className="editorial-steps" data-branches={branches || undefined}>
        {steps.map(({ title, detail, line, end }, i) => {
          const lines = 'L' + line + (end && end > line ? '–' + end : '')
          return <li key={i}>
            <button type="button" className="action" onClick={() => jump(line)} title={'Show source · ' + lines}>
              <span className="editorial-index" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
              <strong>{title}</strong><small>{lines}</small>
              <span className="editorial-detail">{detail}</span>
            </button>
          </li>
        })}
      </ol>
      {timeline && <figure className="expiry-example" aria-label="Example. A value expiring at 12:30 is valid before 12:30 and expired from 12:30 onward.">
        <figcaption>Example expiry · 12:30</figcaption>
        <div aria-hidden="true"><span>Valid</span><span>Expired</span></div>
      </figure>}
    </>}
  </div>
}
