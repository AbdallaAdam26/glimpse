import { Fragment, useMemo, useState } from 'react'
import type { BlockContext } from '../../editor/blockContext'
import { Glyph } from '../../ui/Glyph'
import { useEvidenceButtons } from '../useEvidenceButtons'
import type { EvidenceHandlers } from '../useEvidenceLine'
import type { diagramViews } from './diagramViews'
import { diagramKeys } from './diagramKeys'
import { dataUses } from './dataUses'
import './inspectorDiagram.css'

type Props = {
  block: BlockContext
  path: string
  text: string
  evidence: EvidenceHandlers
  jump: (line: number) => void
  follow: (target: number, origin: number, offset?: number) => void
  initialMode?: DiagramMode
  standalone?: boolean
  expand?: (mode: DiagramMode) => void
  views: ReturnType<typeof diagramViews>
  fromLine: number
  toLine: number
}
type Site = { line: number; label: string; targetLine?: number; targetOffset?: number }
const modes = ['Flow', 'Calls', 'Data'] as const

const paths = {
  Flow: 'M4 2.5v11M4 6c0 3 8 0 8 5v2.5M2 11.5l2 2 2-2M10 11.5l2 2 2-2',
  Calls: 'M2 4h4a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h4m-3-3 3 3-3 3M5 1 2 4l3 3',
  Data: 'M2 4q6-4 12 0-6 4-12 0Zm0 0v8q6 4 12 0V4M2 8q6 4 12 0',
  decision: 'M7 2q1-1 2 0l5 5q1 1 0 2l-5 5q-1 1-2 0L2 9q-1-1 0-2Z',
  exit: 'M13 3v4q0 3-3 3H2m4-4-4 4 4 4',
  origin: 'M3 4.5 8 2l5 2.5v7L8 14l-5-2.5ZM3 4.5 8 7l5-2.5M8 7v7',
  step: 'M4 5h8v6H4Z',
}

function Mark({ name }: {name: keyof typeof paths}) {
  return <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none"
    stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}

export type DiagramMode = typeof modes[number]

export function InspectorDiagram({ initialMode = 'Flow', standalone, block, path, text, fromLine, toLine, evidence, jump, follow, expand, views }: Props) {
  const [mode, change] = useState<DiagramMode>(initialMode)
  const preview = useEvidenceButtons(evidence.flow)
  const flow = views?.branches
  const data = useMemo(() => mode === 'Data' ? dataUses(path, text, block) : [], [mode, path, text, block])
  const calls = block.facts.filter(fact => fact.kind === 'call')
  const incoming = views?.incoming.sites ?? []
  const facts = block.facts.filter(fact => fact.kind !== 'import')
  if (!facts.length && !flow && !incoming.length && !block.sourceRanges?.some(range => range.kind === 'block')) return null

  function node(site: Site, kind: keyof typeof paths = 'step', repeat = false) {
    const { label, line, targetLine, targetOffset } = site
    const active = fromLine <= line && line <= toLine
    const title = label + ' · L' + line
    const visit = () => { if (targetLine !== undefined) follow(targetLine, line, targetOffset) }
    return <div className="inspect-node" data-kind={kind} data-active={active || undefined}>
      <button type="button" {...preview(line, () => jump(line))}
        aria-current={active || undefined} aria-label={title}
        title={targetLine ? title + ' · Double-click to follow' : title}
        onDoubleClick={targetLine ? visit : undefined}>
        <Mark name={kind} /><bdi>{label}</bdi>{!repeat && <small>L{line}</small>}
      </button>
      {targetLine !== undefined && <button type="button" className="inspect-follow"
        aria-label={'Follow ' + label + ' to line ' + targetLine} title={'Follow to line ' + targetLine}
        {...preview(targetLine, visit)}><Glyph name="forward" size={14} /></button>}
    </div>
  }

  function content() {
    if (mode === 'Data') {
      if (!data.length) return <p>No local values could be linked to their uses.</p>
      return <>
        <small>Local values and their uses</small>
        {data.map((binding, i) => <div className="inspect-links" key={i}>
          {node(binding, 'origin')}
          <div>{binding.uses.map(use => <Fragment key={use.line}>{node(use)}</Fragment>)}</div>
        </div>)}
      </>
    }
    if (mode === 'Calls') {
      if (!incoming.length && !calls.length) return <p>No direct calls identified here.</p>
      return <>
        {incoming.length > 0 && <><small>Called by</small>
          {incoming.map(({line, name}, i) => <Fragment key={i}>{node({line, label: name}, 'Calls')}</Fragment>)}</>}
        {calls.length > 0 && <small>Calls from this function</small>}
        <div className="inspect-links">
          {node({line: block.line, label: block.name}, 'origin')}
          {calls.length > 0 && <div>{calls.map((call, i) => <Fragment key={i}>{node(call, 'Calls')}</Fragment>)}</div>}
        </div>
      </>
    }
    if (!flow) return facts.length ? <>
      <small>Source order</small>
      <div className="inspect-steps">
        {facts.map((fact, i) => <Fragment key={i}>{node(fact, fact.kind === 'call' ? 'Calls' : fact.kind === 'return' ? 'exit' : 'step')}</Fragment>)}
      </div>
    </> : <p>No flow detected for this block.</p>

    return <div className="inspect-tree">
      {flow.guards.map(({ condition, exit, line, before }, i) => {
        const label = flow.form === 'jsonParse' ? condition + ' succeeds?' : flow.subject ? flow.subject + ' matches ' + condition + '?' : condition
        return <Fragment key={i}>
          {before?.map((binding, index) => <div key={index} className="inspect-binding">{node(binding, 'origin')}</div>)}
          <div className="inspect-fork">
            {node({ label, line }, 'decision')}
            <div className="inspect-route"><small>Yes</small>{node(exit, 'exit', exit.line === line)}</div>
            <small className="inspect-continue">No</small>
          </div>
        </Fragment>
      })}
      <div className="inspect-end">{node(flow.fallback, 'exit')}</div>
    </div>
  }

  return <div className="inspect-diagram" role="group" aria-label={'Diagram for ' + block.name}
    onKeyDown={event => diagramKeys(event)}>
    {!standalone && <div className="inspect-modes">
      {modes.map(value => <button key={value} type="button" className="action" aria-pressed={mode === value}
        onClick={() => change(value)}><Mark name={value} />{value}</button>)}
      {expand && <button type="button" className="action" aria-label="Diagram" title="Open detailed diagram"
        onClick={() => expand(mode)}><Glyph name="expand" size={14} /></button>}
    </div>}
    <div className="inspect-canvas" data-mode={mode}>{content()}</div>
  </div>
}
