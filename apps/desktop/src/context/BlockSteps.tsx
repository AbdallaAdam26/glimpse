import { useLayoutEffect, useRef } from 'react'
import { blockAvailability } from '../editor/blockNavigation'
import type { ReadingPosition } from '../editor/readingPosition'
import type { OutlineItem } from '../editor/outline'

export type Steps = {
  items?: OutlineItem[]
  position?: ReadingPosition
  move: (action: 'previousBlock' | 'nextBlock') => void
}

export function BlockSteps({ items, position, move }: Steps) {
  const pressed = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    const button = pressed.current
    if (!button) return
    pressed.current = null
    queueMicrotask(() => {
      if (button.isConnected && document.activeElement?.closest('#primary-source')) button.focus()
    })
  })

  const bounds = items && position && blockAvailability(items, position.line, position.column)
  function control(previous: boolean) {
    const label = previous ? 'Previous block' : 'Next block'
    const available = previous ? bounds?.previous : bounds?.next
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
