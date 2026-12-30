import { useMemo, type KeyboardEvent } from 'react'
import { SourceText } from '../context/preview/SourceText'
import type { sourceWarnings } from '../editor/sourceWarnings'
import './sourceReview.css'

type Props = {
  warnings: ReturnType<typeof sourceWarnings>
  label?: string
  hint?: string
  source: string
  line: number
  jump: (line: number) => void
}

function scrollReview(event: KeyboardEvent<HTMLDivElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return
  const frame = event.currentTarget
  const line = parseFloat(getComputedStyle(frame).lineHeight)
  const { scrollLeft, scrollTop } = frame
  switch (event.key) {
    case 'ArrowLeft': frame.scrollLeft -= 40; break
    case 'ArrowRight': frame.scrollLeft += 40; break
    case 'ArrowUp': frame.scrollTop -= line; break
    case 'ArrowDown': frame.scrollTop += line; break
    default: return
  }
  if (frame.scrollTop !== scrollTop || frame.scrollLeft !== scrollLeft) event.preventDefault()
}

export function SourceReview({ warnings, source, line, jump, label = 'Reviewed source', hint = 'Local checks may miss sensitive text.' }: Props) {
  const numbers = useMemo(() => source.split('\n').map((_, index) => line + index).join('\n'), [source, line])

  return <>
    <div>{hint}{warnings.length === 10 && ' Only the first 10 warnings are shown.'}</div>
    <div className="review-lines" onKeyDown={scrollReview}
      onFocus={event => event.currentTarget.scrollIntoView({ block: 'nearest' })}>
      <span aria-hidden="true">{numbers}</span>
      <SourceText label={label} source={source} />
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
