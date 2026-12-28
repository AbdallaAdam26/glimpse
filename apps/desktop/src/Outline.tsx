import type { OutlineItem } from './editor/outline'

type Props = {
  items: OutlineItem[]
  expanded: boolean
  jump: (line: number) => void
}

export function Outline({ items, expanded, jump }: Props) {
  if (!expanded) return <nav id="outline" hidden />
  const parents: number[] = []
  return <nav id="outline" aria-label="Outline">
    <h2>Outline</h2>
    {items.length === 0 && <p>No symbols found</p>}
    {items.map(({ name, kind, line, endLine }, index) => {
      while (parents.length && parents[parents.length - 1] <= endLine) parents.pop()
      const indent = Math.min(parents.length, 5) * 12
      if (endLine > line) parents.push(endLine)
      const range = line === endLine ? line : line + '–' + endLine
      return <button key={index} className="action symbol" onClick={() => jump(line)}
        title={kind + ' ' + name + ' · ' + range}>
        <span style={{ marginLeft: indent }}>{name}</span><small>{line}</small>
      </button>
    })}
  </nav>
}
