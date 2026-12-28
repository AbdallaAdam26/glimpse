import { useState } from 'react'
import type { BlockContext } from '../../editor/blockContext'
import { BlockDiagram } from '../../editor/diagram/BlockDiagram'
import { BranchFlow } from './BranchFlow'
import './flow.css'

type Props = {
  block: BlockContext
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

export function ContextDiagram(props: Props) {
  const [flow, setFlow] = useState(false)
  const branches = supported(props.block)
  return <>
    {branches && <div className="diagram-choice" role="group" aria-label="Diagram type">
      <button className="action" aria-pressed={!flow} onClick={() => setFlow(false)}>Relationships</button>
      <button className="action" aria-pressed={flow} onClick={() => setFlow(true)}>Flow</button>
    </div>}
    {branches && flow
      ? <BranchFlow flow={branches} name={props.block.name} jump={props.jump} />
      : <BlockDiagram {...props} />}
  </>
}
