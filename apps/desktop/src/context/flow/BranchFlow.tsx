import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { BlockContext } from '../../editor/blockContext'
import { Route } from './Route'

type Props = {
  flow: NonNullable<BlockContext['branchFlow']>
  conditions: string[]
  name: string
  jump: (line: number) => void
}

export function BranchFlow({ flow: { guards, fallback }, conditions, name, jump }: Props) {
  const id = useId()
  const [target, setTarget] = useState(-1)
  const [expanded, expand] = useState(-1)
  const graph = useRef<HTMLElement>(null)
  const last = guards.length * 2

  useLayoutEffect(() => {
    const selected = graph.current?.querySelector<HTMLElement>('[data-current=true]')
    if (!selected) return
    const active = document.activeElement
    if (expanded < 0 && active && graph.current?.contains(active)) {
      const distance = selected.getBoundingClientRect().bottom - active.getBoundingClientRect().top
      if (distance + 16 > graph.current.clientHeight) return
    }
    selected.scrollIntoView({ block: 'nearest' })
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
    const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
    const index = buttons.indexOf(event.target as HTMLButtonElement)
    const next = { ArrowDown: index + 1, ArrowRight: index + 1, ArrowUp: index - 1,
      ArrowLeft: index - 1, Home: 0, End: buttons.length - 1 }[event.key]
    if (index >= 0 && next !== undefined) {
      event.preventDefault()
      buttons[next]?.focus()
    }
  }

  function trace(index: number) {
    expand(-1)
    setTarget(index === target ? -1 : index)
  }

  function node(index: number, label: string, line: number) {
    const decision = index < last && index % 2 === 0
    const open = expanded === index
    return <div className={decision ? 'flow-condition' : 'flow-exit'} data-current={index === target}>
      <button id={id + index} className="flow-node" aria-expanded={open} aria-label={label + (label.endsWith(':') ? ' line ' : ', line ') + line}
        onClick={() => {
          setTarget(open ? -1 : index)
          expand(open ? -1 : index)
        }}>
        <span dir="auto">{label}</span><small>L{line}</small>
      </button>
      {open && <button className="action flow-source" aria-label={'Show source at line ' + line}
        onClick={() => jump(line)}>Show source · L{line}</button>}
    </div>
  }

  return <section className="block-diagram branch-flow" aria-label={'Branch flow for ' + name}
    ref={graph} onKeyDown={navigate}>
    <h3>{name}</h3>
    <p>Trace Yes or No. Select a node for source.</p>
    <div className="flow-tree">
      {guards.map(({ condition, line, exit }, i) => {
        const step = i * 2
        const next = guards[i + 1] ?? fallback
        return <div className="flow-step" key={i} role="group" aria-label={'Condition ' + (i + 1)}>
          {node(step, conditions[i], line)}
          <Route answer="No" condition={condition} destination={next.line} targetId={id + (step + 2)}
            taken={target >= step + 2} trace={() => trace(step + 2)} />
          <Route answer="Yes" condition={condition} destination={exit.line} targetId={id + (step + 1)}
            taken={target === step + 1} trace={() => trace(step + 1)} />
          {node(step + 1, exit.label, exit.line)}
        </div>
      })}
      {node(last, fallback.label, fallback.line)}
    </div>
  </section>
}
