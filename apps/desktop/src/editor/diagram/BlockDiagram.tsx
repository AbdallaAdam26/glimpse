import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { BlockContext } from '../blockContext'
import { useRelationshipEvidence } from './useRelationshipEvidence'
import { Connections } from './Connections'
import { relationships, type Relationship } from './relationships'
import './diagram.css'

type Props = {
  block: BlockContext
  onEvidenceLine?: (line: number | undefined) => void
  jump: (line: number) => void
  follow: (target: number, origin: number, offset?: number) => void
}

function Evidence({ block, jump, follow, relation, preview }: Props & {
  relation?: Relationship
  preview: ReturnType<typeof useRelationshipEvidence>
}) {
  const sites = relation?.sites ?? [{ line: block.line, count: 1 }]
  return <>
    {!relation && <code>{block.signature}</code>}
    {sites.map(({ line, count, targetLine, targetOffset }) => (
      <div className="relation-actions" key={line}>
        <button type="button" className="action" {...preview.button(line)}
          onClick={() => {
            preview.clear()
            if (line < block.line || line > block.endLine) follow(line, block.line)
            else jump(line)
          }}
          aria-label={'Show source at line ' + line}>Source · L{line}{count > 1 && ' ×' + count}</button>
        {targetLine !== undefined && <button type="button" className="action"
          aria-label={`Go to definition at line ${targetLine} from line ${line}`}
          {...preview.button(targetLine)}
          onClick={() => { preview.clear(); follow(targetLine, line, targetOffset) }}>Definition · L{targetLine}</button>}
      </div>
    ))}
  </>
}

export function BlockDiagram(props: Props) {
  const { block } = props
  const preview = useRelationshipEvidence(block, props.onEvidenceLine)
  const nodes = relationships(block)
  const kinds = new Set(nodes.map(node => node.kind))
  const title = kinds.size === 1 ? (kinds.has('call') ? 'Calls' : 'Imports') : 'Calls and imports'
  const [choice, select] = useState<{ block: BlockContext, index: number } | null>(null)
  const selected = choice?.block === block ? choice.index : null
  const graph = useRef<HTMLDivElement>(null)
  const details = useId()

  useLayoutEffect(() => {
    const panel = graph.current!.parentElement!
    const item = graph.current!.querySelector<HTMLElement>('.relation-details')?.parentElement
    if (!item) return
    const reveal = () => {
      const oversized = item.offsetHeight + 16 > panel.clientHeight
      item.scrollIntoView({ block: oversized ? 'start' : 'nearest' })
    }
    reveal()
    const observer = new ResizeObserver(() => {
      if (document.activeElement === item.firstElementChild) reveal()
    })
    observer.observe(panel)
    return () => observer.disconnect()
  }, [selected])

  function navigate(event: KeyboardEvent) {
    const buttons = graph.current!.querySelectorAll<HTMLButtonElement>('.relation-node')
    if (event.key === 'Escape' && selected !== null) {
      event.preventDefault()
      event.stopPropagation()
      buttons[selected].focus()
      preview.clear()
      select(null)
      return
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const index = Array.from(buttons).indexOf(event.target as HTMLButtonElement)
    if (index < 0) return
    const next = { ArrowUp: index - 1, ArrowLeft: index - 1, ArrowDown: index + 1,
      ArrowRight: index + 1, Home: 0, End: buttons.length - 1 }[event.key]
    if (next !== undefined) {
      event.preventDefault()
      buttons[next]?.focus()
    }
  }

  function item(index: number, relation?: Relationship) {
    const { label, kind, count } = relation ?? { label: block.name, kind: block.kind, count: 1 }
    const expanded = selected === index
    const line = !relation ? block.line : relation.sites.length === 1 ? relation.sites[0].line : undefined
    return <div key={index} className="relation-item">
      <button type="button" className="relation-node" aria-expanded={expanded} {...preview.button(line)}
        aria-controls={expanded ? details : undefined}
        aria-label={`${kind} ${label}${count > 1 ? ', ' + count + ' occurrences' : ''}`}
        title={label} onClick={event => {
          event.currentTarget.focus({ preventScroll: true })
          select(expanded ? null : { block, index })
        }}>
        <small>{kind}{count > 1 && ' ×' + count}</small>
        <span dir="auto">{label}</span>
      </button>
      {expanded && <div id={details} className="relation-details" role="region" aria-label={'Evidence for ' + label}>
        <Evidence {...props} preview={preview} relation={relation} />
      </div>}
    </div>
  }

  return <section className="block-diagram" aria-label={'Direct relationships for ' + block.name}>
    <div className="relation-intro">
      <h3>{title}</h3>
      {nodes.length > 0 && <p>Select a node for source.</p>}
    </div>
    {block.partial && <p className="partial" role="status">Partial context · Some relationships may be missing.</p>}
    <div className="relation-graph" ref={graph} onKeyDown={navigate}>
      {nodes.length > 0 && <Connections key={nodes.length} selected={selected} />}
      {item(0)}
      {nodes.length > 0 && <div className="relation-branches">
        {nodes.map((node, index) => item(index + 1, node))}
      </div>}
    </div>
    {!nodes.length && <p role="status">No calls or imports in the available evidence.</p>}
  </section>
}
