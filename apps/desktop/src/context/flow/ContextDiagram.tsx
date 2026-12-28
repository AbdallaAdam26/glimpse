import { useState } from 'react'
import type { BlockContext } from '../../editor/blockContext'
import { sliceSource } from '../../editor/sourceRanges'
import { BlockDiagram } from '../../editor/diagram/BlockDiagram'
import { Callers } from '../Callers'
import { CallPath } from './CallPath'
import { isPython, supportsAnalysis } from '../../editor/languages'
import { BranchFlow } from './BranchFlow'
import './flow.css'

type Props = {
  block: BlockContext
  path: string
  text: string
  jump: (line: number) => void
  follow: (target: number, origin: number) => void
}

function supported({ branchFlow, line, endLine }: BlockContext) {
  if (!branchFlow?.guards.length) return
  const valid = (at: number) => Number.isInteger(at) && at >= line && at <= endLine
  let previous = line
  for (const guard of branchFlow.guards) {
    if (!guard.condition || !guard.exit.label || !valid(guard.line) || !valid(guard.exit.line)
      || guard.line < previous || guard.exit.line < guard.line) return
    previous = guard.exit.line
  }
  const last = branchFlow.fallback
  if (last.label && valid(last.line) && last.line >= previous) return branchFlow
}

function conditionLabels(block: BlockContext, guards: NonNullable<BlockContext['branchFlow']>['guards'], pythonSource?: string) {
  if (pythonSource === undefined) return guards.map(({ condition }) => 'if (' + condition + ')')
  const range = block.sourceRanges?.find(item => item.kind === 'block')
  const lines = range ? sliceSource(pythonSource, range).split(/\r\n?|\n/) : []
  return guards.map(({ line, condition }) => {
    const source = lines[line - (range?.line ?? block.line)]
    const keyword = source?.trimStart().match(/^elif\b/) ? 'elif' : 'if'
    return keyword + ' ' + condition + ':'
  })
}

export function ContextDiagram({ path, text, ...props }: Props) {
  const python = isPython(path)
  const calls = props.block.facts.some(item => item.kind === 'call')
  const analysis = supportsAnalysis(path)
  const branches = analysis ? supported(props.block) : undefined
  const choices = ['Relationships']
  if (analysis && calls && !/\.pyi$/i.test(path)) choices.push('Call path')
  if (branches) choices.push('Flow')
  const [view, show] = useState(python && !calls && branches ? 'Flow' : 'Relationships')

  function content() {
    if (view === 'Call path') return <CallPath {...props} path={path} text={text} />
    if (view === 'Flow' && branches) return <BranchFlow flow={branches} name={props.block.name} jump={props.jump}
      conditions={conditionLabels(props.block, branches.guards, python ? text : undefined)} />
    const relationships = <BlockDiagram {...props} />
    if (!python || !props.block.callers?.length) return relationships
    return <div className="relationships-with-callers">
      {relationships}
      <Callers block={props.block} follow={props.follow} />
    </div>
  }

  return <>
    {choices.length > 1 && <div className="diagram-choice" role="group" aria-label="Diagram type">
      {choices.map(choice => <button key={choice} className="action" aria-pressed={view === choice}
        onClick={() => show(choice)}>{choice}</button>)}
    </div>}
    {content()}
  </>
}
