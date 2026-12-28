import { useEffect, useEffectEvent } from 'react'
import type { WorkspaceActions } from './navigation/commands'

export const modifier = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+'

export function useFileShortcuts(open: () => void, save: () => void, browse: () => void,
  commands: () => void, quick: () => void, workspace?: WorkspaceActions) {
  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (event.isComposing) return
    if (event.altKey) {
      if (!workspace || event.metaKey || event.ctrlKey || event.shiftKey) return
      if (event.target instanceof Element && event.target.closest('input, textarea, select')) return
      const back = event.key === 'ArrowLeft' && workspace.canBack
      const forward = event.key === 'ArrowRight' && workspace.canForward
      if (!back && !forward) return
      if (document.querySelector('dialog[open]')) return
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) workspace.editor(back ? 'back' : 'forward')
      return
    }
    if (!event.metaKey && !event.ctrlKey) return
    const key = event.key.toLowerCase()
    if (key === 's' && event.target instanceof Element && event.target.closest('#notes form')) return
    if (key === 'p' && event.shiftKey && !workspace?.symbols) return
    if (key !== 'o' && key !== 'p' && (event.shiftKey || !['s', 'k'].includes(key))) return
    event.preventDefault()
    if (key === 'k' || key === 'p') event.stopPropagation()
    if (event.repeat || document.querySelector('dialog[open]')) return
    if (key === 'k') commands()
    else if (key === 'p' && event.shiftKey) workspace?.symbols?.()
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
