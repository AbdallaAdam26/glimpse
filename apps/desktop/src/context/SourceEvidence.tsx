import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { ReportLine } from './useEvidenceLine'
import { useEvidenceButtons } from './useEvidenceButtons'
import type { BlockContext } from '../editor/blockContext'
import { ContextIcon } from './ContextIcon'
import { defaults } from '../readerSettings'
import { useReaderPreferences } from '../useReaderSettings'

type Props = {
  all?: boolean
  onEvidenceLine: ReportLine
  block: BlockContext
  language: 'Python' | 'Rust' | 'JavaScript or TypeScript'
  jump: (line: number) => void
  follow: (target: number, origin: number, offset?: number) => void
}

function pythonEvidence(facts: BlockContext['facts']) {
  const rows: BlockContext['facts'] = []
  for (const fact of facts) {
    const previous = rows.at(-1)
    if (fact.kind === 'call' && fact.targetLine === undefined && previous?.kind === 'return' &&
        previous.line === fact.line && previous.label === 'return ' + fact.label) {
      rows[rows.length - 1] = { ...previous, label: previous.label + '(…)' }
    } else rows.push(fact)
  }
  return rows
}

function evidencePair(facts: BlockContext['facts'], index: number) {
  const first = facts[index]
  const second = facts[index + 1]
  if (!first || first.line !== second?.line || first.line === facts[index - 1]?.line || first.line === facts[index + 2]?.line) return
  if (first.kind === 'guard' && /^if\b/.test(first.label) && second.kind === 'return' &&
      /^return (true|false|null|None|True|False)$/.test(second.label)) return 'guard'
  if (first.kind === 'return' && second.kind === 'call' && second.targetLine !== undefined &&
      first.label.startsWith('return ' + second.label + '(') && first.label.endsWith(')')) return 'return'
}

export function SourceEvidence({ all, block, language, jump, follow, onEvidenceLine }: Props) {
  const { evidenceRows } = useReaderPreferences().settings
  const id = useId()
  const [expanded, setExpanded] = useState(false)
  useLayoutEffect(() => setExpanded(false), [evidenceRows])
  const { summary } = block
  const facts = language === 'Python' && block.partial ? pythonEvidence(block.facts) : block.facts
  const initial = facts.slice(0, evidenceRows)
  const preview = evidenceRows === defaults.evidenceRows && summary && !block.partial && !block.rangesPartial
    ? initial.filter(item => item.kind !== 'return' && item.kind !== 'guard')
    : initial
  const visible = all || expanded ? facts : preview
  const condensed = preview.length < initial.length
  const firstHidden = condensed ? initial.findIndex(item => !preview.includes(item)) : evidenceRows
  const button = useEvidenceButtons(onEvidenceLine, visible.length)
  const firstExtra = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (expanded) firstExtra.current?.focus()
  }, [expanded])

  if (!facts.length) return null
  const python = language === 'Python'
  const rust = language === 'Rust'
  const remaining = facts.length - preview.length
  const toggle = evidenceRows === 0 || condensed
    ? (expanded ? 'Hide' : 'Show') + ' source evidence (' + facts.length + ')'
    : expanded ? 'Show fewer' : 'Show ' + remaining + ' more'
  return <>
    {!!visible.length && <h4 className="source-heading">Line by line</h4>}
    <ol className="source-facts" hidden={!visible.length} id={id} aria-label="Source evidence">
      {visible.map(({ kind, label, line, targetLine, targetOffset }, index) => {
        const prefix = python && kind === 'throw' ? 'raise' : kind
        const keyword = kind === 'return' || kind === 'throw' || (kind === 'await' && !rust)
        const code = keyword && label.startsWith(prefix + ' ') ? label.slice(prefix.length + 1) : label
        const showKind = kind !== 'import' && !(rust && kind === 'await') && !(keyword && label === prefix)
        const paired = (index + 1 < visible.length && evidencePair(visible, index)) ||
          (evidencePair(visible, index - 1) && (kind === 'call' ? 'call' : 'exit'))
        return <li key={index} data-pair={paired}>
          <button ref={index === firstHidden ? firstExtra : undefined} className="action evidence"
            {...button(line, () => jump(line))}
            aria-label={(showKind ? prefix + ' ' + code : code) + ', line ' + line}>
            {showKind && paired !== 'guard' && <span>{prefix}</span>}
            {paired !== 'call' && <code title={kind === 'call' ? code : undefined}>{code}</code>}
            {paired !== 'guard' && paired !== 'return' && <small>L{line}</small>}
          </button>
          {targetLine !== undefined && <button className="action definition"
            aria-label={'Go to definition of ' + label + ' at line ' + targetLine}
            title={'Definition of ' + label + ' · L' + targetLine}
            {...button(targetLine, () => follow(targetLine, line, targetOffset))}>
            <ContextIcon name="definition" />L{targetLine}
          </button>}
        </li>
      })}
    </ol>
    {!all && remaining > 0 && <button className="action context-disclosure" aria-controls={id} aria-expanded={expanded}
      onClick={event => {
        if (expanded) event.currentTarget.focus()
        setExpanded(!expanded)
      }}>{toggle}</button>}
  </>
}
