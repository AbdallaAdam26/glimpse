import type { KeyboardEvent } from 'react'

export function diagramKeys(event: KeyboardEvent, selector = 'button') {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(selector))
  const index = buttons.indexOf(event.target as HTMLButtonElement)
  const next = { ArrowDown: index + 1, ArrowRight: index + 1, ArrowUp: index - 1,
    ArrowLeft: index - 1, Home: 0, End: buttons.length - 1 }[event.key]
  if (index >= 0 && next !== undefined) {
    event.preventDefault()
    buttons[next]?.focus()
  }
}
