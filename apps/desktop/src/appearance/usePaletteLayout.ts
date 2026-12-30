import { useLayoutEffect, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'

const compact = matchMedia('(max-width: 760px), (max-height: 580px)')

export function usePaletteLayout(dialog: RefObject<HTMLDialogElement | null>) {
  const [cards, setCards] = useState(() => !compact.matches)
  useLayoutEffect(() => {
    function resize() {
      const panel = dialog.current
      const active = document.activeElement
      const moving = panel?.contains(active) && active?.matches('.theme-previews button, .studio-base select')
      flushSync(() => setCards(!compact.matches))
      if (!moving || active?.isConnected) return
      const target = panel?.querySelector<HTMLElement>('.studio-base select, .theme-previews [aria-pressed=true]')
        ?? panel?.querySelector<HTMLElement>('.theme-previews button')
      target?.focus()
    }
    compact.addEventListener('change', resize)
    return () => compact.removeEventListener('change', resize)
  }, [dialog])
  return cards
}
