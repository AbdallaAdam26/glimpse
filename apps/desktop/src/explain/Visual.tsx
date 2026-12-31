import { Fragment, useState } from 'react'
import type { BlockContext } from '../editor/blockContext'
import { branchText, fallbackText, bindingText } from '../context/flow/branchText'
import { diagramKeys } from '../context/flow/diagramKeys'
import { Glyph } from '../ui/Glyph'
import './visual.css'

type Props = {
  block: BlockContext
  path: string
  text: string
  jump: (line: number) => void
  expiryLines?: number[]
  expand: () => void
  fromLine: number
  toLine: number
}

type Step = { label: string; line: number; end?: number; detail: string }
type Row = Step & { check?: boolean; exit?: Step }
type Flow = NonNullable<BlockContext['branchFlow']>

// Group the object and expiry guards only for the verified expiration pattern.
// Both early returns and the final comparison can lead to the same false result.
function expiration([read, object, numeric, compare]: number[], block: BlockContext) {
  const call = block.facts.find(f => f.kind === 'call' && f.line === read)
  const session = call?.label === 'readCache' && /session/i.test(block.name)
  const rows: Row[] = [
    { label: session ? 'Read cache' : 'Look up value', line: read, detail: session ? 'Look up the saved session using its key.' : 'The lookup supplies the value to check.' },
    { label: session ? 'Session object?' : 'Object found?', line: object, check: true, detail: 'A missing value or a non-object fails this check.' },
    { label: 'Numeric expiry?', line: block.branchFlow?.guards[1]?.line ?? numeric, end: numeric, check: true, detail: 'The object must have an expiresAt field containing a number.' },
    { label: 'Still active?', line: compare, check: true, detail: 'The expiry must be later than now. At the exact expiry time, the session is invalid.' },
  ]
  return {
    rows,
    last: { label: 'Valid', line: compare, detail: 'All checks pass and the function returns true.' },
    shared: { label: 'Invalid', line: object, end: compare, detail: 'Any failed check returns false. Select a decision above to see its source.' },
  }
}

function branches(flow: Flow) {
  const rows: Row[] = []
  for (const [index, guard] of flow.guards.entries()) {
    guard.before?.forEach((binding, i) => rows.push({ ...binding, detail: bindingText(guard, i) }))
    const { test, explanation, chosen } = branchText(flow, index)
    rows.push({
      label: test + '?', line: guard.line, check: true, detail: explanation,
      exit: { ...guard.exit, detail: chosen },
    })
  }
  return { rows, last: { ...flow.fallback, detail: fallbackText(flow) }, shared: undefined }
}

export function Visual({ block, jump, expiryLines, expand, fromLine, toLine }: Props) {
  const [selected, select] = useState<string>()
  if (!block.branchFlow) return null
  const { rows, last, shared } = expiryLines ? expiration(expiryLines, block) : branches(block.branchFlow)
  const steps = [...rows.flatMap(row => row.exit ? [row, row.exit] : [row]), last, ...(shared ? [shared] : [])]
  const matches = (step: Step) => step.line <= toLine && (step.end ?? step.line) >= fromLine
  const active: Step = steps.find(step => step.label === selected && step.line === fromLine) ??
    steps.find(matches) ?? rows.find(row => row.check) ?? last
  const range = 'L' + active.line + (active.end && active.end > active.line ? '–' + active.end : '')

  function node(step: Step, kind: 'check' | 'read' | 'result' | 'positive' | 'negative') {
    return <button type="button" className="visual-node" data-node={kind} aria-current={active === step || undefined}
      title={step.label + ' · L' + step.line} onClick={() => { select(step.label); jump(step.line) }}>
      {kind === 'read' && <svg aria-hidden="true" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.4">
        <ellipse cx="9" cy="4" rx="6" ry="2.4" />
        <path d="M3 4v10a6 2.4 0 0 0 12 0V4M3 9a6 2.4 0 0 0 12 0" />
      </svg>}
      {kind === 'check' && <Glyph name="value" size={18} />}
      {kind === 'positive' && <Glyph name="check" size={16} />}
      {kind === 'negative' && <Glyph name="close" size={16} />}
      <bdi>{step.label}</bdi>
    </button>
  }

  return <div className="visual-flow" role="group" aria-label={'Decision flow for ' + block.name}
    onKeyDown={event => diagramKeys(event)}>
    <div className="visual-map" data-shared={!!shared}>
      <button type="button" className="action visual-expand" onClick={expand}
        title="Open detailed diagram" aria-label="Diagram"><Glyph name="expand" size={15} /></button>
      {rows.map((row, i) => <Fragment key={i}>
        <div className="visual-row">
          {node(row, row.check ? 'check' : 'read')}
          {row.exit && <><span className="visual-across">Yes</span>{node(row.exit, 'result')}</>}
          {shared && row.check && <span className="visual-turn" data-join={rows[i - 1]?.check}>No</span>}
        </div>
        <div className="visual-row visual-link">
          <span className="visual-down">{row.check && (shared ? 'Yes' : 'No')}</span>
          {shared && row.check && <span className="visual-rail" data-end={i === rows.length - 1} />}
        </div>
      </Fragment>)}
      <div className="visual-row">
        {node(last, shared ? 'positive' : 'result')}
        {shared && node(shared, 'negative')}
      </div>
    </div>
    <div className="visual-caption" aria-live="polite">
      <button type="button" className="action" aria-label={'Show source for ' + active.label + ' · ' + range} onClick={() => jump(active.line)}>
        <bdi>{active.label}</bdi><small>{range}</small>
      </button>
      <p>{active.detail}</p>
    </div>
  </div>
}
