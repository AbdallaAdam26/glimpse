import type { KeyboardEvent } from 'react'
import { scopedSymbols } from './navigation/symbolScopes'
import type { OutlineItem } from './editor/outline'
import { BrowserIcon } from './folders/BrowserIcon'
import './folders/outline.css'

type Props = {
  items: OutlineItem[]
  expanded: boolean
  jump: (line: number) => void
}

function navigate(event: KeyboardEvent<HTMLElement>) {
  if (event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return
  const { key } = event
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return
  const rows = event.currentTarget.querySelectorAll<HTMLButtonElement>('.symbol')
  const index = Array.from(rows).indexOf(event.target as HTMLButtonElement)
  if (index < 0) return
  event.preventDefault()
  const next = key === 'Home' ? 0 : key === 'End' ? rows.length - 1 : index + (key === 'ArrowUp' ? -1 : 1)
  rows[next]?.focus()
}

function icon(kind: string) {
  if (['class', 'interface', 'type', 'enum', 'struct', 'trait', 'namespace'].includes(kind)) return 'type'
  if (['method', 'function'].includes(kind)) return 'function'
  return 'value'
}

export function Outline({ items, expanded, jump }: Props) {
  if (!expanded) return <nav id="outline" hidden />
  return <nav id="outline" aria-label="Outline" onKeyDown={navigate}>
    <h2>Outline <small>{items.length}</small></h2>
    {items.length === 0 && <p>No symbols found</p>}
    {scopedSymbols(items).map(({ item: { name, kind, line, endLine }, scope }, index) => {
      const indent = Math.min(scope.length, 5) * 12
      const range = line === endLine ? line : line + '–' + endLine
      return <button key={index} className="action symbol" onClick={() => jump(line)}
        title={kind + ' ' + name + ' · ' + range}>
        <span data-nested={indent > 0 || undefined} style={{ marginLeft: indent }}><BrowserIcon icon={icon(kind)} />{name}</span>
        <small>{line}</small>
      </button>
    })}
  </nav>
}
