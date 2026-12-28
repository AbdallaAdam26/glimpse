import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { BlockContext } from '../blockContext'
import './dependencies.css'

type Item = NonNullable<BlockContext['imports']>[number]
type Props = {
  block: BlockContext
  paths: ReadonlyMap<string, string | null>
  jump: (line: number) => void
  renderPeek: (item: Item, relativePath: string) => ReactNode
}

function ImportActions({ item, path, jump, renderPeek }: Pick<Props, 'jump' | 'renderPeek'> & {
  item: Item, path?: string | null
}) {
  const [open, toggle] = useState(false)
  const preview = useId()
  const actions = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    actions.current?.scrollIntoView({ block: open ? 'start' : 'nearest' })
  }, [open])
  return <>
    <div className="dependency-actions" ref={actions}>
      <button type="button" className="action" aria-label={'Show import at line ' + item.line}
        onClick={() => jump(item.line)}>Import · L{item.line}</button>
      {path && <button type="button" className="action" aria-expanded={open}
        aria-controls={open ? preview : undefined} onClick={() => toggle(!open)}>Peek</button>}
    </div>
    {open && path && <div id={preview}>{renderPeek(item, path)}</div>}
  </>
}

function navigate(event: KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if (event.key === 'Escape') {
    const active = event.currentTarget.querySelector<HTMLButtonElement>(
      '.dependency-actions button[aria-expanded=true]')
      ?? event.currentTarget.querySelector<HTMLButtonElement>('.dependency-item[aria-expanded=true]')
    if (!active) return
    event.preventDefault()
    event.stopPropagation()
    active.focus()
    active.click()
    return
  }
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.dependency-item'))
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  if (index < 0) return
  const next = { ArrowUp: index - 1, ArrowLeft: index - 1, ArrowDown: index + 1,
    ArrowRight: index + 1, Home: 0, End: buttons.length - 1 }[event.key]
  if (next !== undefined) {
    event.preventDefault()
    buttons[next]?.focus()
  }
}

export function DependencyMap(props: Props) {
  const { block } = props
  return <DependencyTree {...props} key={JSON.stringify([block.revision, block.line, block.name, block.imports])} />
}

function DependencyTree({ block, paths, jump, renderPeek }: Props) {
  const [choice, select] = useState<number>()
  const details = useId()
  const modules = new Map<string, number[]>()
  const items = block.imports ?? []
  items.forEach(({ specifier }, index) => {
    const group = modules.get(specifier)
    if (group) group.push(index)
    else modules.set(specifier, [index])
  })
  const partial = block.partial || Array.from(modules.keys()).some(key => !paths.has(key))

  return <section className="dependency-map" aria-label={'Dependencies for ' + block.name} onKeyDown={navigate}>
    <strong dir="auto">{block.name}</strong>
    {partial && <p className="partial" role="status">Partial dependencies · Some imports may be missing or unchecked.</p>}
    {!items.length && <p>No direct imports to show.</p>}
    <ul>{Array.from(modules, ([specifier, indexes]) => {
      const path = paths.get(specifier)
      const status = path ?? (paths.has(specifier) ? 'Unresolved' : 'Not checked')
      return <li key={specifier} className={choice !== undefined && indexes.includes(choice) ? 'selected' : undefined}>
        <bdi>{specifier}</bdi>
        <small><bdi>{status}</bdi></small>
        <ul aria-label={specifier + ' · ' + status}>{indexes.map(index => {
          const item = items[index]
          const label = item.imported === item.local ? item.local : item.imported + ' as ' + item.local
          const active = index === choice
          return <li key={index} className={active ? 'selected' : undefined}>
            <button className="dependency-item" type="button" aria-expanded={active}
              aria-controls={active ? details : undefined} onClick={() => select(active ? undefined : index)}>
              <bdi>{label}</bdi><small>L{item.line}</small>
            </button>
            {active && <div id={details}>
              <ImportActions key={path} item={item} path={path} jump={jump} renderPeek={renderPeek} />
            </div>}
          </li>
        })}</ul>
      </li>
    })}</ul>
  </section>
}
