import { useSyncExternalStore, type ReactNode } from 'react'
import { Ellipsis, GitBranch, History, ListTree, Search, SquarePen, Workflow } from 'lucide-react'
import type { NoteStatus } from '../notes/model'
import type { Panel, WorkspaceActions } from './commands'
import { modifier } from '../shortcuts'
import './sidebarRail.css'

const wide = matchMedia('(min-width: 940px) and (min-height: 400px)')
function subscribe(update: () => void) {
  wide.addEventListener('change', update)
  return () => wide.removeEventListener('change', update)
}

export function useSidebarRail() {
  return useSyncExternalStore(subscribe, () => wide.matches)
}

export type RailTools = {
  projectControl?: ReactNode
  panel: Panel | null
  noteStatus: NoteStatus
  noteHint?: string
  openSection: (section: 'Git' | 'Local revisions') => void
}

type Props = RailTools & {
  workspace: WorkspaceActions
  disabled: boolean
  search: () => void
  related?: () => void
  more: () => void
}

const searchKey = modifier === '⌘' ? '⇧⌘F' : 'Ctrl+Shift+F'

export function SidebarRail({ projectControl, panel, noteStatus, noteHint, workspace, disabled, search, related, more, openSection }: Props) {
  return <nav className="sidebar-rail" aria-label="Workspace tools">
    {projectControl}
    {projectControl && <button aria-label="Project search" data-hint={'Project search · ' + searchKey}
      aria-keyshortcuts="Meta+Shift+F Control+Shift+F" aria-haspopup="dialog" disabled={disabled} onClick={search}><Search /></button>}
    {projectControl && <span className="rail-divider" />}
    {workspace.symbols && <button aria-label="Structure" data-hint="Structure" aria-controls="outline"
      aria-expanded={panel === 'outline'} onClick={() => workspace.toggle('outline')}><ListTree /></button>}
    {related && <button aria-label="Related files" data-hint="Related files" disabled={disabled}
      aria-haspopup="dialog" onClick={related}><Workflow /></button>}
    <button className="notes-toggle" aria-label="Notes" aria-description={noteHint} aria-controls="notes"
      aria-expanded={panel === 'notes'} aria-keyshortcuts="F9" data-status={noteStatus}
      data-hint={'Notes · F9' + (noteHint ? ' · ' + noteHint : '')} onClick={() => workspace.toggle('notes')}><SquarePen /></button>
    <button aria-label="More tools" data-hint="More tools" aria-haspopup="dialog" disabled={disabled} onClick={more}><Ellipsis /></button>
    <button className="rail-git" aria-label="Git comparison" data-hint="Git comparison" aria-haspopup="dialog"
      disabled={disabled} onClick={() => openSection('Git')}><GitBranch /></button>
    <button aria-label="Local history" data-hint="Local history" aria-haspopup="dialog"
      disabled={disabled} onClick={() => openSection('Local revisions')}><History /></button>
  </nav>
}
