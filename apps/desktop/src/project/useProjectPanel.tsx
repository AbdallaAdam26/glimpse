import { useEffect, useSyncExternalStore } from 'react'
import { modifier } from '../shortcuts'
import type { Project } from './ProjectFiles'

const wide = matchMedia('(min-width: 940px)')
function subscribe(change: () => void) {
  wide.addEventListener('change', change)
  return () => wide.removeEventListener('change', change)
}

export function useProjectPanel(project: Project | undefined, covered: boolean, reveal: () => void, focus: () => void) {
  const desktop = useSyncExternalStore(subscribe, () => wide.matches)
  const visible = !!project?.visible && desktop && !covered
  function toggle() {
    if (!project) return
    if (covered) reveal()
    if (!project.visible || visible) project.toggle()
    if (visible) focus()
  }
  useEffect(() => {
    if (!desktop || !project) return
    function shortcut(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'b' || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey ||
        event.isComposing || event.repeat || document.querySelector('dialog[open]')) return
      if (event.target instanceof Element && event.target.closest('input,textarea,[data-reference],#notes')) return
      event.preventDefault()
      event.stopPropagation()
      toggle()
    }
    window.addEventListener('keydown', shortcut, true)
    return () => window.removeEventListener('keydown', shortcut, true)
  })
  const control = desktop && project && <button className="action file-tool" aria-label="Project files" aria-expanded={visible}
    aria-controls="project-files" aria-keyshortcuts="Meta+B Control+B" data-hint={'Project files · ' + modifier + 'B'} onClick={toggle}>
    <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.45" aria-hidden="true">
      <rect x="2.5" y="3.5" width="15" height="13" rx="2.5" />
      <path d="M8 4v12M5 7h1m-1 3h1" strokeLinecap="round" />
    </svg>
  </button>
  return { visible, control }
}
