import { Folder } from 'lucide-react'
import { useEffect } from 'react'
import { modifier } from '../shortcuts'
import type { Project } from './ProjectFiles'

export function useProjectPanel(project: Project | undefined, covered: boolean, reveal: () => void, focus: () => void) {
  const visible = !!project?.visible && !covered
  function toggle() {
    if (!project) return
    if (covered) reveal()
    if (!project.visible || visible) project.toggle()
    if (visible) focus()
    else requestAnimationFrame(() => document.querySelector<HTMLElement>('#project-files [role=tree]')?.focus())
  }
  useEffect(() => {
    if (!project) return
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
  const control = project && <button className="action file-tool" aria-label="Project files" aria-expanded={visible}
    aria-controls="project-files" aria-keyshortcuts="Meta+B Control+B" data-hint={'Project files · ' + modifier + 'B'} onClick={toggle}>
    <Folder size={18} />
  </button>
  return { mounted: visible, control }
}
