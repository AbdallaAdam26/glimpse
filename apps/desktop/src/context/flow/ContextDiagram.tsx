import { useState } from 'react'
import type { BlockContext } from '../../editor/blockContext'
import { sliceSource } from '../../editor/sourceRanges'
import { BlockDiagram } from '../../editor/diagram/BlockDiagram'
import { Callers } from '../Callers'
import { BranchFlow } from './BranchFlow'
import './flow.css'

type Props = {
  block: BlockContext
  pythonSource?: string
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

export function ContextDiagram({ pythonSource, ...props }: Props) {
  const branches = supported(props.block)
  const relationships = <BlockDiagram {...props} />
  const [flow, setFlow] = useState(() => pythonSource !== undefined && !props.block.facts.some(item => item.kind === 'call'))
  return <>
    {branches && <div className="diagram-choice" role="group" aria-label="Diagram type">
      <button className="action" aria-pressed={!flow} onClick={() => setFlow(false)}>Relationships</button>
      <button className="action" aria-pressed={flow} onClick={() => setFlow(true)}>Flow</button>
    </div>}
    {branches && flow
      ? <BranchFlow flow={branches} name={props.block.name} jump={props.jump}
          conditions={conditionLabels(props.block, branches.guards, pythonSource)} />
      : pythonSource !== undefined && props.block.callers?.length
        ? <div className="relationships-with-callers">
            {relationships}
            <Callers block={props.block} follow={props.follow} />
          </div>
        : relationships}
  </>
}
