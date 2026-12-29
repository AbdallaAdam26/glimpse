import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { BlockContext } from '../../editor/blockContext'
import type { callPath } from '../../editor/callPath'
import type { ReportLine } from '../useEvidenceLine'
import { CallPurpose, useCallPreview } from './CallPurpose'
import { diagramKeys } from './diagramKeys'
import './callPath.css'

type Graph = NonNullable<ReturnType<typeof callPath>>
type Props = {
  onEvidenceLine?: ReportLine
  path: string
  text: string
  block: BlockContext
  follow: (target: number, origin: number) => void
  jump: (line: number) => void
}

function Tree({ graph, go, onEvidenceLine }: { graph: Graph; go: (line: number) => void; onEvidenceLine?: ReportLine }) {
  const { active, link } = useCallPreview(onEvidenceLine, go)
  const nodes = new Map(graph.nodes.map(node => [node.line, node]))
  const links = new Map<number, Map<number, Set<number>>>()
  for (const { from, to, line } of graph.edges) {
    const targets = links.get(from) ?? new Map<number, Set<number>>()
    const sites = targets.get(to) ?? new Set<number>()
    sites.add(line)
    targets.set(to, sites)
    links.set(from, targets)
  }

  function branch(line: number, parents: number[], sites?: Set<number>): React.ReactNode {
    const node = nodes.get(line)
    if (!node) return null
    const caller = nodes.get(parents[parents.length - 1])
    const cycle = parents.includes(line)
    const children = !cycle && parents.length < 2 ? links.get(line) : undefined
    return <li key={line}>
      <button className="flow-node" {...link(line, cycle ? undefined : node.summary?.text)}
        aria-label={'Go to definition of ' + node.name + ' at line ' + line + (cycle ? ', cycle' : '')}>
        <span dir="auto">{node.name}</span><small>{cycle && 'Cycle · '}L{line}</small>
      </button>
      {sites && caller && <div className="call-sites">
        {Array.from(sites, site => <button key={site} className="action" {...link(site)}
          aria-label={'Call from ' + caller.name + ' to ' + node.name + ' at line ' + site}>Call · L{site}</button>)}
      </div>}
      {children && <ul>{Array.from(children, ([to, at]) => branch(to, [...parents, line], at))}</ul>}
    </li>
  }

  return <>
    <ul className="call-tree">{branch(graph.nodes[0].line, [])}</ul>
    {active?.purpose && <CallPurpose {...active} />}
  </>
}

export function CallPath({ path, text, block, follow, jump, onEvidenceLine }: Props) {
  const region = useRef<HTMLElement>(null)
  const [graph, setGraph] = useState<Graph | null | 'failed'>()
  useEffect(() => {
    let active = true
    import('../../editor/callPath').then(({ callPath }) => {
      if (active) setGraph(callPath(path, text, block))
    }).catch(() => { if (active) setGraph('failed') })
    return () => { active = false }
  }, [path, text, block])

  useLayoutEffect(() => {
    const panel = region.current
    if (graph && panel?.matches(':focus-visible') && document.hasFocus()) {
      panel.querySelector<HTMLButtonElement>('.flow-node')?.focus()
    }
  }, [graph])

  function go(line: number) {
    if (line === block.line) jump(line)
    else follow(line, block.line)
  }

  return <section ref={region} tabIndex={graph === undefined ? 0 : -1}
    className="block-diagram call-path" aria-label={'Call path for ' + block.name} onKeyDown={diagramKeys}>
    {graph === undefined ? <p role="status">Reading local calls…</p>
      : graph === 'failed' ? <p role="alert">Couldn’t read local calls. Reopen Call path to retry.</p>
      : !graph?.nodes.length || !graph.edges.length ? <p role="status">No verified local call path available for this block.</p>
      : <>
        <p>In this file · Up to two calls deep</p>
        {graph.truncated && <p role="status" className="partial">Partial path · Some calls may be missing.</p>}
        <Tree graph={graph} go={go} onEvidenceLine={onEvidenceLine} />
      </>}
  </section>
}
