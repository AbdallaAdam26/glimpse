import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReportLine } from './useEvidenceLine'
import { useEvidenceButtons } from './useEvidenceButtons'
import type { BlockContext } from '../editor/blockContext'
import { useReaderPreferences } from '../useReaderSettings'

type Props = {
  onEvidenceLine: ReportLine
  facts: BlockContext['facts']
  language: 'Python' | 'Rust' | 'JavaScript or TypeScript'
  jump: (line: number) => void
  follow: (target: number, origin: number, offset?: number) => void
}

export function SourceEvidence({ facts, language, jump, follow, onEvidenceLine }: Props) {
  const { evidenceRows } = useReaderPreferences().settings
  const id = useId()
  const [expanded, setExpanded] = useState(false)
  useLayoutEffect(() => setExpanded(false), [evidenceRows])
  const visible = expanded ? facts : facts.slice(0, evidenceRows)
  const button = useEvidenceButtons(onEvidenceLine, visible.length)
  const firstExtra = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (expanded) firstExtra.current?.focus()
  }, [expanded])

  if (!facts.length) return null
  const python = language === 'Python'
  const rust = language === 'Rust'
  const remaining = facts.length - evidenceRows
  const toggle = evidenceRows === 0
    ? (expanded ? 'Hide' : 'Show') + ' source evidence (' + facts.length + ')'
    : expanded ? 'Show fewer' : 'Show ' + remaining + ' more'
  return <>
    <ol hidden={!visible.length} id={id} aria-label="Source evidence">
      {visible.map(({ kind, label, line, targetLine, targetOffset }, index) => {
        const prefix = python && kind === 'throw' ? 'raise' : kind
        const keyword = kind === 'return' || kind === 'throw' || (kind === 'await' && !rust)
        const code = keyword && label.startsWith(prefix + ' ') ? label.slice(prefix.length + 1) : label
        const showKind = kind !== 'import' && !(rust && kind === 'await') && !(keyword && label === prefix)
        return <li key={index}>
          <button ref={index === evidenceRows ? firstExtra : undefined} className="action evidence"
            {...button(line, () => jump(line))}
            aria-label={(showKind ? prefix + ' ' + code : code) + ', line ' + line}>
            {showKind && <span>{prefix}</span>}<code>{code}</code><small>L{line}</small>
          </button>
          {targetLine !== undefined && <button className="action definition"
            aria-label={'Go to definition of ' + label + ' at line ' + targetLine}
            {...button(targetLine, () => follow(targetLine, line, targetOffset))}>Definition · L{targetLine}</button>}
        </li>
      })}
    </ol>
    {remaining > 0 && <button className="action context-disclosure" aria-controls={id} aria-expanded={expanded}
      onClick={event => {
        if (expanded) event.currentTarget.focus()
        setExpanded(!expanded)
      }}>{toggle}</button>}
  </>
}
