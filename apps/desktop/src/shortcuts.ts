import { useEffect, useEffectEvent } from 'react'

export const modifier = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+'

export function useFileShortcuts(open: () => void, save: () => void, browse: () => void,
  commands: () => void, quick: () => void) {
  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing) return
    const key = event.key.toLowerCase()
    if (key === 's' && event.target instanceof Element && event.target.closest('#notes form')) return
    if (key !== 'o' && (event.shiftKey || !['s', 'k', 'p'].includes(key))) return
    event.preventDefault()
    if (key === 'k' || key === 'p') event.stopPropagation()
    if (event.repeat || document.querySelector('dialog[open]')) return
    if (key === 'k') commands()
    else if (key === 'p') quick()
    else if (key === 's') save()
    else if (event.shiftKey) browse()
    else open()
  })

  useEffect(() => {
    function keydown(event: KeyboardEvent) { shortcut(event) }
    window.addEventListener('keydown', keydown, true)
    return () => window.removeEventListener('keydown', keydown, true)
  }, [])
}
