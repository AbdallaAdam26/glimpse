import { useLayoutEffect, useRef } from 'react'
import type { OutlineItem } from '../editor/outline'

export type Steps = {
  items?: OutlineItem[]
  line?: number
  move: (action: 'previousBlock' | 'nextBlock') => void
}

export function BlockSteps({ items, line, move, name }: Steps & { name?: string }) {
  const pressed = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    const button = pressed.current
    if (!button) return
    pressed.current = null
    queueMicrotask(() => {
      if (button.isConnected && document.activeElement?.closest('#primary-source')) button.focus()
    })
  })

  const first = items?.at(0)
  const last = items?.at(-1)
  function control(previous: boolean) {
    const label = previous ? 'Previous block' : 'Next block'
    const edge = previous ? first : last
    const adjacent = items?.at(previous ? 1 : -2)
    const available = !!edge && !!line && ((previous ? line > edge.line : line < edge.line) ||
      (line === edge.line && adjacent?.line === line && name !== edge.name))
    return <button type="button" className="action" title={label} aria-label={label}
      aria-disabled={!available} tabIndex={available ? 0 : -1}
      onClick={event => {
        if (!available) return
        pressed.current = event.currentTarget
        move(previous ? 'previousBlock' : 'nextBlock')
      }}>
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"
        strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={previous ? 'M3 10l5-5 5 5' : 'M3 6l5 5 5-5'} />
      </svg>
    </button>
  }

  return <div className="block-steps" role="group" aria-label="Block navigation">
    {control(true)}
    {control(false)}
  </div>
}
