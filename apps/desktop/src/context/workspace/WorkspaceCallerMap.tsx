import { useId, useLayoutEffect, useMemo, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { workspaceCallerMap } from '../../editor/workspaceCallerMap'
import { diagramKeys } from '../flow/diagramKeys'
import { IncomingEdges } from '../flow/IncomingEdges'
import type { Group } from './scan'

type Props = {
  groups: Group[]
  declaration: { name: string; line: number }
  current: string
  selected: number
  select: (index: number) => void
  renderGroup: (group: Group) => ReactNode
}

export function WorkspaceCallerMap({ groups, declaration, current, selected, select, renderGroup }: Props) {
  const { nodes, omitted } = useMemo(() => workspaceCallerMap(groups), [groups])
  const id = useId()
  const details = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    details.current?.parentElement?.scrollIntoView({ block: 'nearest' })
  }, [selected])

  function navigate(event: KeyboardEvent) {
    if (event.key === 'Escape' && selected >= 0) {
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.querySelector<HTMLButtonElement>('[aria-expanded=true]')?.focus()
      select(-1)
    } else diagramKeys(event, 'button.relation-node')
  }

  return <div className="block-diagram caller-map" role="region" aria-label={'Caller files for ' + declaration.name}
    onKeyDown={navigate}>
    <p>Select a file to inspect its calls.</p>
    {omitted > 0 && <div className="partial" role="status">
      {omitted} more {omitted === 1 ? 'file' : 'files'} in List.
    </div>}
    <div className="relation-graph">
      <IncomingEdges selected={selected} />
      <div className="relation-branches">
        {nodes.map(({ group, label }, index) => {
          const expanded = selected === index
          const count = group.sites.length
          return <div className="relation-item" key={group.relativePath}>
            <button className="relation-node" aria-expanded={expanded} aria-controls={expanded ? id : undefined}
              title={group.relativePath} onClick={event => {
                event.currentTarget.focus({ preventScroll: true })
                select(expanded ? -1 : index)
              }}>
              <span dir="auto">{label}</span>
              <small>{count} {count === 1 ? 'call' : 'calls'}</small>
            </button>
            {expanded && <div ref={details} id={id}>{renderGroup(group)}</div>}
          </div>
        })}
      </div>
      <div className="relation-item">
        <div className="relation-node" title={current}>
          <small>Declaration · L{declaration.line}</small>
          <span dir="auto">{declaration.name}</span>
        </div>
      </div>
    </div>
  </div>
}
