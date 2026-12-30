import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { BlockContext } from '../../editor/blockContext'
import type { incomingCalls } from '../../editor/incomingCalls'
import type { ReportLine } from '../useEvidenceLine'
import { useEvidenceButtons } from '../useEvidenceButtons'
import { diagramKeys } from './diagramKeys'
import { IncomingEdges } from './IncomingEdges'
import './callerMap.css'

type Props = {
  resume?: { index: number; label: string }
  onEvidenceLine?: ReportLine
  block: BlockContext
  incoming: ReturnType<typeof incomingCalls>
  follow: (target: number, origin: number) => void
  jump: (line: number) => void
}

function callerLabel(site: { name: string; line: number }) {
  return 'Caller ' + site.name + ' at line ' + site.line
}

export function CallerMap({ resume, block, incoming: { sites, partial }, follow, jump, onEvidenceLine }: Props) {
  const preview = useEvidenceButtons(onEvidenceLine)
  const id = useId()
  const [choice, select] = useState<{ block: BlockContext; index: number } | undefined>(() => {
    const site = resume && sites[resume.index]
    if (resume && site && resume.label === callerLabel(site)) return { block, index: resume.index }
  })
  const selected = choice?.block === block ? choice.index : -1
  const details = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    details.current?.parentElement?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  function navigate(event: KeyboardEvent) {
    if (event.key === 'Escape' && selected >= 0) {
      event.stopPropagation()
      event.preventDefault()
      event.currentTarget.querySelector<HTMLButtonElement>('[aria-expanded=true]')?.focus()
      select(undefined)
    } else diagramKeys(event, '.relation-node')
  }

  function node(index: number) {
    const site = sites[index]
    const { name, line } = site ?? block
    const label = site ? callerLabel(site) : 'Declaration ' + name + ' at line ' + line
    const expanded = selected === index
    return <div key={index} className="relation-item">
      <button {...preview(line)} className="relation-node" aria-label={label} title={label} aria-expanded={expanded}
        aria-controls={expanded ? id : undefined} onClick={event => {
          event.currentTarget.focus({ preventScroll: true })
          select(expanded ? undefined : { block, index })
        }}>
        <small>{site ? 'Call' : 'Declaration'} · L{line}</small>
        <span dir="auto">{name}</span>
      </button>
      {expanded && <div className="branch-details" id={id} ref={details} role="region" aria-label={label}>
        {site && <p><bdi>{name}</bdi> calls <bdi>{block.name}</bdi> on line {line}.</p>}
        {site && !site.excerpt ? <small>Excerpt unavailable</small> : <code>{site ? site.excerpt : block.signature}</code>}
        <button className="action flow-source" aria-label={'Show source at line ' + line}
          {...preview(line, () => site ? follow(line, block.line) : jump(line))}>Show source · L{line}</button>
      </div>}
    </div>
  }

  return <section className="block-diagram caller-map" aria-label={'Callers of ' + block.name} onKeyDown={navigate}>
    <h3>Callers in this file</h3>
    {partial && <p className="partial" role="status">Partial map · Some callers may be missing.</p>}
    <div className="relation-graph">
      <IncomingEdges key={'edges-' + sites.length} selected={selected} />
      <div className="relation-branches">{sites.map((_, index) => node(index))}</div>
      {node(sites.length)}
    </div>
  </section>
}
