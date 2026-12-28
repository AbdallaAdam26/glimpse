import { useLayoutEffect, useRef } from 'react'
import type { OutlineItem } from '../editor/outline'
import './symbolTrail.css'

type Props = { items: OutlineItem[]; jump: (line: number) => void }

export function SymbolTrail({ items, jump }: Props) {
  const bar = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const node = bar.current
    if (!node) return
    const reveal = () => {
      if (!node.contains(document.activeElement)) node.scrollLeft = node.scrollWidth
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(node)
    return () => observer.disconnect()
  }, [items])

  return <nav className="symbol-trail" aria-label="Symbol breadcrumbs" ref={bar}>
    {items.map(({ name, kind, line }, index) => {
      const label = name + ' · ' + kind + ' · Line ' + line
      return <button key={index} title={label} aria-label={label}
        onClick={() => jump(line)}><bdi>{name}</bdi></button>
    })}
  </nav>
}
