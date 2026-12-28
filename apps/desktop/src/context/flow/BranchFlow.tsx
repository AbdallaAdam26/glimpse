import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { BlockContext } from '../../editor/blockContext'
import type { ReportLine } from '../useEvidenceLine'
import { useEvidenceButtons } from '../useEvidenceButtons'
import { diagramKeys } from './diagramKeys'
import { BranchDetails } from './BranchDetails'
import { Route } from './Route'

type Props = {
  flow: NonNullable<BlockContext['branchFlow']>
  onEvidenceLine?: ReportLine
  conditions: string[]
  text: string
  name: string
  jump: (line: number) => void
}

export function BranchFlow({ flow: { form, guards, fallback }, conditions, text, name, jump, onEvidenceLine }: Props) {
  const preview = useEvidenceButtons(onEvidenceLine)
  const conditional = form === 'conditional'
  const id = useId()
  const details = id + '-details'
  const [target, setTarget] = useState(-1)
  const [expanded, expand] = useState(-1)
  const graph = useRef<HTMLElement>(null)
  const last = guards.length * 2

  useLayoutEffect(() => {
    const panel = graph.current
    const selected = panel?.querySelector<HTMLElement>('[data-current=true]')
    if (!panel || !selected) return
    const active = document.activeElement
    if (expanded < 0 && active && panel.contains(active)) {
      const distance = selected.getBoundingClientRect().bottom - active.getBoundingClientRect().top
      if (distance + 16 > panel.clientHeight) return
    }
    const oversized = selected.offsetHeight + 16 > panel.clientHeight
    selected.scrollIntoView({ block: oversized ? 'start' : 'nearest' })
  }, [target, expanded])

  function navigate(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key === 'Escape' && target >= 0) {
      event.stopPropagation()
      event.preventDefault()
      graph.current?.querySelector<HTMLButtonElement>('[aria-expanded=true]')?.focus()
      expand(-1)
      setTarget(-1)
      return
    }
    diagramKeys(event)
  }

  function trace(index: number) {
    expand(-1)
    setTarget(index === target ? -1 : index)
  }

  function node(index: number, label: string, line: number, explanation: string, anchor = label) {
    const decision = index < last && index % 2 === 0
    const open = expanded === index
    return <div className={decision ? 'flow-condition' : 'flow-exit'} data-current={index === target}>
      <button {...preview(line)} id={id + index} className="flow-node" aria-expanded={open}
        aria-controls={open ? details : undefined} aria-describedby={open ? details + '-reason' : undefined}
        aria-label={label + (label.endsWith(':') ? ' line ' : ', line ') + line}
        onClick={() => {
          setTarget(open ? -1 : index)
          expand(open ? -1 : index)
        }}>
        <span dir="auto">{label}</span><small>L{line}</small>
      </button>
      {open && <BranchDetails id={details} text={text} line={line} anchor={anchor} explanation={explanation} jump={jump} />}
    </div>
  }

  return <section className="block-diagram branch-flow" aria-label={'Branch flow for ' + name}
    ref={graph} onKeyDown={navigate}>
    <h3>{name}</h3>
    <p>{conditional ? 'Trace the returned value. Yes means truthy, No means falsy.' : 'Trace Yes or No. Select a node for details.'}</p>
    <div className="flow-tree">
      {guards.map(({ condition, line, exit }, i) => {
        const step = i * 2
        const next = guards[i + 1] ?? fallback
        const destination = guards[i + 1] ? 'the next condition' : 'the fallback'
        const explanation = conditional
          ? 'Yes selects the first value when the condition is truthy. No selects the second when it is falsy.'
          : `Yes takes the exit on line ${exit.line}. No leads to ${destination} on line ${next.line}.`
        const chosen = conditional
          ? 'The value of this expression is returned when the condition is truthy.'
          : `The Yes branch from line ${line} leads to this exit.`
        return <div className="flow-step" key={i} role="group" aria-label={'Condition ' + (i + 1)}>
          {node(step, conditions[i], line, explanation, condition)}
          <Route answer="No" condition={condition} destination={next.line} targetId={id + (step + 2)}
            taken={target >= step + 2} trace={() => trace(step + 2)} />
          <Route answer="Yes" condition={condition} destination={exit.line} targetId={id + (step + 1)}
            taken={target === step + 1} trace={() => trace(step + 1)} />
          {node(step + 1, exit.label, exit.line, chosen)}
        </div>
      })}
      {node(last, fallback.label, fallback.line, conditional
        ? 'The value of this expression is returned when the condition is falsy.'
        : 'This is the fallback when all conditions are false.')}
    </div>
  </section>
}
