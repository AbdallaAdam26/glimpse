import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import type { OutlineItem } from '../editor/outline'
import './symbolTrail.css'

type Props = { items: OutlineItem[]; jump: (line: number) => void }

function reveal(node: HTMLElement) {
  const focused = document.activeElement
  if (!focused || !node.contains(focused)) {
    node.scrollLeft = node.scrollWidth
    return
  }
  const { left, right } = node.getBoundingClientRect()
  const button = focused.getBoundingClientRect()
  node.scrollLeft += Math.min(0, button.left - left) + Math.max(0, button.right - right)
}

function navigate(event: KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing) return
  const node = event.currentTarget
  const active = document.activeElement
  if (!(active instanceof HTMLButtonElement)) return
  let target: Element | null
  switch (event.key) {
    case 'Home': target = node.firstElementChild; break
    case 'End': target = node.lastElementChild; break
    case 'ArrowLeft': target = active.previousElementSibling; break
    case 'ArrowRight': target = active.nextElementSibling; break
    case 'Escape': target = document.querySelector('#primary-source .cm-content'); break
    default: return
  }
  event.preventDefault()
  event.stopPropagation()
  if (target instanceof HTMLElement) target.focus({ preventScroll: true })
}

export function SymbolTrail({ items, jump }: Props) {
  const bar = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const node = bar.current
    if (!node) return
    reveal(node)
    const observer = new ResizeObserver(() => reveal(node))
    observer.observe(node)
    return () => observer.disconnect()
  }, [items])

  return <nav className="symbol-trail" aria-label="Symbol breadcrumbs" ref={bar}
    onKeyDown={navigate}
    onFocus={event => reveal(event.currentTarget)}
    onBlur={({ currentTarget, relatedTarget }) => {
      if (relatedTarget && !currentTarget.contains(relatedTarget)) currentTarget.scrollLeft = currentTarget.scrollWidth
    }}>
    {items.map(({ name, kind, line }, index) => {
      const label = name + ' · ' + kind + ' · Line ' + line
      return <button key={index} title="" data-hint={label} aria-label={label}
        onClick={() => jump(line)}><bdi>{name}</bdi></button>
    })}
  </nav>
}
