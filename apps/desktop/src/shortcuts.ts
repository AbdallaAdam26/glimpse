import { useEffect, useEffectEvent } from 'react'

export const modifier = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+'

export function useFileShortcuts(open: () => void, save: () => void) {
  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey || event.isComposing) return
    const key = event.key.toLowerCase()
    if (!['o', 's'].includes(key)) return
    event.preventDefault()
    if (!event.repeat && !document.querySelector('dialog[open]')) void (key === 'o' ? open() : save())
  })

  useEffect(() => {
    function keydown(event: KeyboardEvent) { shortcut(event) }
    window.addEventListener('keydown', keydown, true)
    return () => window.removeEventListener('keydown', keydown, true)
  }, [])
}
