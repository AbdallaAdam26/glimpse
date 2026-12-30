import { isTauri } from '@tauri-apps/api/core'
import { useEffect, useEffectEvent } from 'react'
import type { WorkspaceActions } from './navigation/commands'

export const modifier = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl+'
export const optionModifier = modifier === '⌘' ? '⌥' : 'Alt+'
export const wrapShortcut = /^(Win|Linux)/.test(navigator.platform) ? 'Alt+Z' : undefined

type Actions = Record<'create' | 'open' | 'save' | 'browse' | 'palette' | 'quick' | 'search' | 'workspaceSymbols', () => void> & {
  workspace?: WorkspaceActions
}

export function isFileShortcut(key: string, shift: boolean) {
  return (shift ? ['o', 'p', 'f'] : ['n', 'o', 'p', 's', 'k', 't']).includes(key.toLowerCase())
}

export function useFileShortcuts({ create, open, save, browse, palette, quick, search, workspaceSymbols, workspace }: Actions) {
  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (event.isComposing) return
    const reference = event.target instanceof Element && event.target.closest('[data-reference]')
    if (event.altKey) {
      if (!workspace || event.metaKey || event.ctrlKey || event.shiftKey) return
      if (event.target instanceof Element && event.target.closest('input, textarea, select')) return
      const wrap = wrapShortcut && event.key.toLowerCase() === 'z' && !event.defaultPrevented &&
        event.keyCode !== 229 && !event.getModifierState('AltGraph') &&
        event.target instanceof Element && event.target === document.activeElement &&
        event.target.matches('#primary-source .cm-content, [data-reference] .cm-content')
      const back = !reference && event.key === 'ArrowLeft' && workspace.canBack
      const forward = !reference && event.key === 'ArrowRight' && workspace.canForward
      if (!wrap && !back && !forward) return
      if (document.querySelector('dialog[open]')) return
      event.preventDefault()
      event.stopPropagation()
      if (event.repeat) return
      if (wrap) workspace.toggleWrap()
      else workspace.editor(back ? 'back' : 'forward')
      return
    }
    if (!event.metaKey && !event.ctrlKey) return
    const key = event.key.toLowerCase()
    if (reference && (key === 'n' || key === 's' || (key === 'p' && event.shiftKey) ||
        ((key === 'z' || key === 'y') && !(event.target instanceof HTMLInputElement)))) {
      event.preventDefault()
      event.stopPropagation()
      return
    }
    if (key === 's' && event.target instanceof Element && event.target.closest('#notes form')) return
    if (key === 'p' && event.shiftKey && !workspace?.symbols) return
    if (key === 't' && !isTauri()) return
    if (!isFileShortcut(key, event.shiftKey)) return
    event.preventDefault()
    if (['n', 'k', 'p', 'f', 't'].includes(key)) event.stopPropagation()
    if (event.repeat || document.querySelector('dialog[open]')) return
    if (key === 'n') create()
    else if (key === 'k') palette()
    else if (key === 'f') search()
    else if (key === 't') workspaceSymbols()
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
