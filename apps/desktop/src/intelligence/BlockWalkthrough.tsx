import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ContextDisclosure } from '../context/ContextDisclosure'
import type { ReportLine } from '../context/useEvidenceLine'
import type { BlockContext } from '../editor/blockContext'
import { blockWalkthrough } from '../editor/blockWalkthrough'
import type { AccessWorkspace } from './accessWorkspace'
import { comparisonBoundary } from './comparisonBoundary'
import { useReportedLine } from './useReportedLine'
import './blockWalkthrough.css'

type Props = {
  block: BlockContext
  path: string
  text: string
  workspace?: AccessWorkspace
  jump: (line: number) => void
  onEvidenceLine?: ReportLine
  resume?: boolean
  start?: boolean
}
type StepsProps = Pick<Props, 'jump' | 'onEvidenceLine'> & Pick<BlockContext, 'insights'> & {
  steps: ReturnType<typeof blockWalkthrough>
  boundary?: string
  opening: 'start' | 'resume' | undefined
}

function stepInsight(step: StepsProps['steps'][number], insights: BlockContext['insights'], boundary?: string) {
  if (step.excerpt.startsWith('…') || step.excerpt.endsWith('…')) return
  const key = (text: string) => text.trim().replace(/\s+/g, ' ').replace(/\.$/, '').replace(/^Calls /, 'Call to ')
  const shown = [step.excerpt, step.description, ...step.description.split(' · ')].map(key)
  for (const kind of ['tradeoff', 'strength', 'behavior']) {
    if (kind === 'behavior' && boundary) return boundary
    const match = insights?.find(item => item.line === step.line && item.kind === kind &&
      item.text.length <= 160 && item.text.trim() && !shown.includes(key(item.text)))
    if (match) return match.text.trim()
  }
}

function Steps({ steps, insights, boundary, jump, opening, onEvidenceLine }: StepsProps) {
  const container = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [focused, setFocused] = useState(false)
  const [hovered, setHovered] = useState(false)
  const step = steps[index]
  const last = steps.length - 1
  const insight = stepInsight(step, insights, index === last ? boundary : undefined)
  useReportedLine(focused || hovered ? step.line : undefined, onEvidenceLine)

  useLayoutEffect(() => {
    if (opening === 'start') container.current?.closest('.block-walkthrough')?.scrollIntoView({ block: 'start' })
  }, [opening])

  function go(target: number) {
    setIndex(Math.max(0, Math.min(last, target)))
  }

  function navigate(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    switch (event.key) {
      case 'ArrowLeft': case 'ArrowUp': go(index - 1); break
      case 'ArrowRight': case 'ArrowDown': go(index + 1); break
      case 'Home': go(0); break
      case 'End': go(last); break
      default: return
    }
    event.preventDefault()
    event.stopPropagation()
  }

  return <div ref={container} className="walkthrough-steps" onKeyDown={navigate}
    onFocus={() => setFocused(true)}
    onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
    }}
    onPointerMove={event => {
      if (event.pointerType !== 'touch') setHovered(true)
    }}
    onPointerLeave={() => setHovered(false)}
    onPointerCancel={() => setHovered(false)}>
    <div>Local parser · Source order{steps.length === 12 && ' · 12-step limit'}</div>
    <div className="walkthrough-controls">
      <button type="button" className="action" aria-disabled={index === 0} onClick={() => go(index - 1)}
        aria-keyshortcuts="ArrowLeft ArrowUp Home">Previous step</button>
      <button type="button" className="action" aria-disabled={index === last} onClick={() => go(index + 1)}
        aria-keyshortcuts="ArrowRight ArrowDown End" autoFocus={opening !== 'resume'}>Next step</button>
    </div>
    <div role="status" aria-atomic="true">
      <div className="walkthrough-position"><span>Step {index + 1} of {steps.length}</span><small>L{step.line}</small></div>
      <div>{step.description}</div>
      <code>{step.excerpt}</code>
      {insight && <div className="walkthrough-insight">{insight}</div>}
    </div>
    <button type="button" className="action" onClick={() => {
      setHovered(false)
      jump(step.line)
    }}>Show source</button>
  </div>
}

export function BlockWalkthrough({ block, path, text, workspace, jump, onEvidenceLine, resume, start }: Props) {
  const steps = useMemo(() => blockWalkthrough(path, text, block), [path, text, block, block?.revision])
  const [opening, setOpening] = useState<StepsProps['opening']>(start ? 'start' : resume ? 'resume' : undefined)
  useEffect(() => setOpening(undefined), [])
  if (steps.length < 2) return null
  const scope = JSON.stringify([workspace?.id, workspace?.relativePath, path, block.revision])
  return <ContextDisclosure key={scope} block={block} text={text} initiallyOpen={!!opening}
    className="block-walkthrough" label="Walkthrough" region="Walkthrough">
    <Steps steps={steps} insights={block.insights} boundary={comparisonBoundary(path, block, steps[steps.length - 1])}
      jump={jump} opening={opening} onEvidenceLine={onEvidenceLine} />
  </ContextDisclosure>
}
