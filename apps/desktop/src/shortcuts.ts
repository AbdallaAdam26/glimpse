import { useEffect, useEffectEvent } from 'react'

export const modifier = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+'

export function useFileShortcuts(open: () => void, save: () => void, browse: () => void) {
  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing) return
    const key = event.key.toLowerCase()
    if (key === 's' && event.target instanceof Element && event.target.closest('#notes form')) return
    if (key !== 'o' && (key !== 's' || event.shiftKey)) return
    event.preventDefault()
    if (event.repeat || document.querySelector('dialog[open]')) return
    if (key === 's') save()
    else if (event.shiftKey) browse()
    else open()
  })

  useEffect(() => {
    function keydown(event: KeyboardEvent) { shortcut(event) }
    window.addEventListener('keydown', keydown, true)
    return () => window.removeEventListener('keydown', keydown, true)
  }, [])
}
