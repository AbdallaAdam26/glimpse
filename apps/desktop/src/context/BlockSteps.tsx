import { useLayoutEffect, useRef } from 'react'
import { useFileHint } from '../navigation/useFileHint'
import { blockAvailability } from '../editor/blockNavigation'
import type { ReadingPosition } from '../editor/readingPosition'
import type { OutlineItem } from '../editor/outline'

export type Steps = {
  items?: OutlineItem[]
  position?: ReadingPosition
  move: (action: 'previousBlock' | 'nextBlock') => void
}

function BrowseBlocks({ open }: { open: () => void }) {
  const { hint, events } = useFileHint()
  const label = 'Browse block summaries'
  return <>
    <button type="button" className="action" aria-label={label} data-hint={label} aria-haspopup="dialog"
      {...events} onClick={event => {
        event.currentTarget.focus({ preventScroll: true })
        open()
      }}>
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor"
        strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
        <circle cx="6.6" cy="6.6" r="4.5" />
        <path d="m10 10 4 4" />
      </svg>
    </button>
    {hint}
  </>
}

export function BlockSteps({ items, position, move, browse }: Steps & { browse?: () => void }) {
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
    {browse && <BrowseBlocks open={browse} />}
    {control(true)}
    {control(false)}
  </div>
}
