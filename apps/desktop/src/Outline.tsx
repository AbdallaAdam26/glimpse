import { scopedSymbols } from './navigation/symbolScopes'
import type { OutlineItem } from './editor/outline'

type Props = {
  items: OutlineItem[]
  expanded: boolean
  jump: (line: number) => void
}

export function Outline({ items, expanded, jump }: Props) {
  if (!expanded) return <nav id="outline" hidden />
  return <nav id="outline" aria-label="Outline">
    <h2>Outline</h2>
    {items.length === 0 && <p>No symbols found</p>}
    {scopedSymbols(items).map(({ item: { name, kind, line, endLine }, scope }, index) => {
      const indent = Math.min(scope.length, 5) * 12
      const range = line === endLine ? line : line + '–' + endLine
      return <button key={index} className="action symbol" onClick={() => jump(line)}
        title={kind + ' ' + name + ' · ' + range}>
        <span style={{ marginLeft: indent }}>{name}</span><small>{line}</small>
      </button>
    })}
  </nav>
}
