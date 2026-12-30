import { Fragment, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { BlockContext } from '../../editor/blockContext'
import type { ReportLine } from '../useEvidenceLine'
import { useEvidenceButtons } from '../useEvidenceButtons'
import { diagramKeys } from './diagramKeys'
import { bindingText, branchText, fallbackText, flowGuide } from './branchText'
import { localFlowText } from './localFlowText'
import { BranchDetails } from './BranchDetails'
import { Route } from './Route'
import { useFlowLayout } from './useFlowLayout'
import './wideFlow.css'

type Props = {
  flow: NonNullable<BlockContext['branchFlow']>
  onEvidenceLine?: ReportLine
  conditions: string[]
  text: string
  path: string
  block: BlockContext
  jump: (line: number) => void
}

export function BranchFlow({ flow, conditions, text, path, block, jump, onEvidenceLine }: Props) {
  const local = useMemo(() => localFlowText(path, text, block), [path, text, block])
  const { name } = block
  const preview = useEvidenceButtons(onEvidenceLine)
  const { guards, fallback } = flow
  const id = useId()
  const details = id + '-details'
  const [target, setTarget] = useState(-1)
  const [expanded, expand] = useState(-1)
  const graph = useRef<HTMLElement>(null)
  const simple = guards.length === 1 && !guards[0].before?.length && !flow.form
  useFlowLayout(graph, simple)
  const fork = guards.length === 1 && (guards[0].before?.length ?? 0) <= 1
  const pair = guards.length === 2 && !guards.some(guard => guard.before?.length)
  const sequence = [...guards.flatMap(guard => [...(guard.before ?? []), guard, guard.exit]), fallback]

  useLayoutEffect(() => {
    const panel = graph.current
    const selected = panel?.querySelector<HTMLElement>('[data-current=true]')
    if (!panel) return
    const active = document.activeElement
    if (!selected) {
      if (panel.hasAttribute('data-overview')) {
        panel.scrollTop = 0
        if (active && panel.contains(active)) active.scrollIntoView({ block: 'nearest' })
      }
      return
    }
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

  function node(index: number, kind: 'binding' | 'condition' | 'exit', label: string, explanation: string) {
    const { line, column } = sequence[index]
    const open = expanded === index
    const split = simple && kind === 'exit' ? label.indexOf('(') : -1
    return <div key={index} className={'flow-' + kind} data-current={index === target}>
      <button {...preview(line)} id={id + index} className="flow-node" aria-expanded={open}
        aria-controls={open ? details : undefined} aria-describedby={open ? details + '-reason' : undefined}
        aria-label={label + (label.endsWith(':') ? ' line ' : ', line ') + line}
        onClick={event => {
          event.currentTarget.focus({ preventScroll: true })
          setTarget(open ? -1 : index)
          expand(open ? -1 : index)
        }}>
        <span dir="auto">{split > 0 ? <>{label.slice(0, split)}<wbr />{label.slice(split)}</> : label}</span><small>L{line}</small>
      </button>
      {open && <BranchDetails id={details} text={text} line={line} column={column} explanation={explanation} jump={jump} />}
    </div>
  }

  return <section className="block-diagram branch-flow" aria-label={'Branch flow for ' + name}
    ref={graph} onKeyDown={navigate}>
    <h3>{name}</h3>
    <p>{local?.guide ?? flowGuide(flow)}</p>
    <div className="flow-tree" data-layout={fork ? 'fork' : pair ? 'pair' : 'stack'}>
      {guards.map((guard, i) => {
        const { exit, before = [] } = guard
        const step = sequence.indexOf(guard)
        const { test, noTest, explanation, chosen } = branchText(flow, i, local?.reasons[i])
        return <Fragment key={i}>
          {before.map((binding, index) => node(step - before.length + index, 'binding', binding.label,
            bindingText(guard, index)))}
          <div className="flow-step" role="group" aria-label={'Condition ' + (i + 1)}>
            {node(step, 'condition', conditions[i], explanation)}
            <Route answer="No" condition={noTest ?? test} destination={sequence[step + 2].line} targetId={id + (step + 2)}
              taken={target >= step + 2} trace={() => trace(step + 2)} />
            <Route answer="Yes" condition={test} destination={exit.line} targetId={id + (step + 1)}
              taken={target === step + 1} trace={() => trace(step + 1)} />
            {node(step + 1, 'exit', exit.label, chosen)}
          </div>
        </Fragment>
      })}
      {node(sequence.length - 1, 'exit', fallback.label, fallbackText(flow))}
    </div>
  </section>
}
