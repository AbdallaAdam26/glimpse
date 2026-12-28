import { useMemo, useState, type KeyboardEvent } from 'react'
import { ContextDisclosure } from '../context/ContextDisclosure'
import type { BlockContext } from '../editor/blockContext'
import { blockWalkthrough } from '../editor/blockWalkthrough'
import './blockWalkthrough.css'

type Props = { block: BlockContext; path: string; text: string; jump: (line: number) => void }
type StepsProps = { steps: ReturnType<typeof blockWalkthrough>; jump: Props['jump'] }

function Steps({ steps, jump }: StepsProps) {
  const [index, setIndex] = useState(0)
  const step = steps[index]
  const last = steps.length - 1

  function move(delta: number) {
    setIndex(current => Math.max(0, Math.min(last, current + delta)))
  }

  function navigate(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    switch (event.key) {
      case 'ArrowLeft': case 'ArrowUp': move(-1); break
      case 'ArrowRight': case 'ArrowDown': move(1); break
      case 'Home': setIndex(0); break
      case 'End': setIndex(last); break
      default: return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  return <div className="walkthrough-steps" onKeyDown={navigate}>
    <div>Local parser · Source order{steps.length === 12 && ' · 12-step limit'}</div>
    <div className="walkthrough-controls">
      <button type="button" className="action" aria-disabled={index === 0} onClick={() => move(-1)}
        aria-keyshortcuts="ArrowLeft ArrowUp Home">Previous step</button>
      <button type="button" className="action" aria-disabled={index === last} onClick={() => move(1)}
        aria-keyshortcuts="ArrowRight ArrowDown End" autoFocus>Next step</button>
    </div>
    <div role="status" aria-atomic="true">
      <div className="walkthrough-position"><span>Step {index + 1} of {steps.length}</span><small>L{step.line}</small></div>
      <div>{step.description}</div>
      <code>{step.excerpt}</code>
    </div>
    <button type="button" className="action" onClick={() => jump(step.line)}>Show source</button>
  </div>
}

export function BlockWalkthrough({ block, path, text, jump }: Props) {
  const steps = useMemo(() => blockWalkthrough(path, text, block), [path, text, block, block.revision])
  if (steps.length < 2) return null
  return <ContextDisclosure key={JSON.stringify([path, block.revision])} block={block} text={text}
    className="block-walkthrough" label="Walkthrough" region="Walkthrough">
    <Steps steps={steps} jump={jump} />
  </ContextDisclosure>
}
