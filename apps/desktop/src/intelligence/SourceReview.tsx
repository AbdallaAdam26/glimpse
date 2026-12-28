import { useMemo } from 'react'
import { SourceText } from '../context/preview/SourceText'
import type { sourceWarnings } from '../editor/sourceWarnings'
import './sourceReview.css'

type Props = {
  warnings: ReturnType<typeof sourceWarnings>
  source: string
  line: number
  endLine: number
  dirty?: boolean
  jump: (line: number) => void
}

export function SourceReview({ warnings, source, line, endLine, dirty, jump }: Props) {
  const numbers = useMemo(() =>
    Array.from({ length: endLine - line + 1 }, (_, index) => line + index).join('\n'), [line, endLine])

  return <>
    <div>Local only{dirty === undefined ? '' : dirty ? ' · Unsaved changes' : ' · Saved'}</div>
    <div>Local checks may miss sensitive text.{warnings.length === 10 && ' Only the first 10 warnings are shown.'}</div>
    <div className="review-lines">
      <span aria-hidden="true">{numbers}</span>
      <SourceText label="Reviewed source" source={source} />
    </div>
    {warnings.length > 0 && <ul aria-label="Sensitive text warnings">
      {warnings.map(warning => {
        const target = line + warning.line - 1
        const label = warning.kind === 'private-key' ? 'Possible private key' : 'Possible credential'
        return <li key={target + warning.kind}>
          <button type="button" className="action" aria-label={`Jump to line ${target} · ${label}`}
            onClick={() => jump(target)}>L{target} · {label}</button>
        </li>
      })}
    </ul>}
  </>
}
