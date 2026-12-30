import { useSidebarRail, type RailTools } from './SidebarRail'
import { EntryName } from '../folders/EntryName'
import { dragRegion } from '../macWindow'
import { useContext, type KeyboardEvent, type ReactNode } from 'react'
import type { OutlineItem } from '../editor/outline'
import { FilePath } from './FilePath'
import { FileState, FileStatus } from './FileStatus'
import { FileIcon } from './FileIcon'
import { useFileHint } from './useFileHint'
import { SymbolTrail } from './SymbolTrail'
import type { NoteStatus } from '../notes/model'
import type { Panel, WorkspaceActions } from './commands'
import { useFileOverflow } from './FileOverflow'
import './fileBar.css'

type Props = WorkspaceActions & {
  trail?: OutlineItem[]
  jump: (line: number) => void
  panel: Panel | null
  panelKey: (event: KeyboardEvent<HTMLElement>) => void
  busy: boolean
  noteStatus: NoteStatus
  projectControl?: ReactNode
  openSection: RailTools['openSection']
  editorTools?: ReactNode
  folder: ReactNode
  actions: (workspace: WorkspaceActions, context?: ReactNode, rail?: RailTools) => ReactNode
}

export function FileBar({ trail, jump, panel, panelKey, busy, noteStatus, projectControl, openSection, editorTools, folder, actions, ...workspace }: Props) {
  const wide = useSidebarRail()
  const { path, history, toggle, distractionFree } = workspace
  const { hint, events } = useFileHint()
  const { opener, projectName } = useContext(FileState)
  const overflow = useFileOverflow(busy || distractionFree, projectName)
  const noteHint = noteStatus === 'draft' ? 'Unsaved draft' : noteStatus === 'saving' ? 'Saving' : undefined
  const rail = wide && !distractionFree ? { projectControl, panel, noteStatus, noteHint, openSection } : undefined
  const parts = path.split(/[\\/]/)
  const name = parts.pop() || path
  const parent = parts.pop()

  return (
    <header data-tauri-drag-region={dragRegion} {...events} className="filebar document-bar" data-quiet={distractionFree || undefined} onKeyDown={event => { overflow.keyDown(event); panelKey(event) }}>
      {hint}
      {!distractionFree && <>
        {overflow.more}
        <div {...overflow.group}>
          {opener}
          {folder}
          <button className="action file-tool" aria-label="History" disabled={busy} aria-haspopup="dialog"
            onClick={history}><FileIcon name="history" /></button>
        </div>
      </>}
      {!rail && projectControl}
      <div className="filepath" title={path}>
        {distractionFree ? <strong><EntryName name={name} /></strong> : <FilePath key={path} path={path} name={name} />}
        <FileStatus>
          {trail?.length ? <SymbolTrail items={trail} jump={jump} />
            : !distractionFree && parent && <small className="path-parent"><FileIcon name="folder" /><bdi>{parent}</bdi></small>}
        </FileStatus>
      </div>
      {!distractionFree && <>
        {editorTools}
        {!rail && workspace.symbols && <button className="action file-tool" aria-label="Outline" data-hint="Outline" aria-controls="outline" aria-expanded={panel === 'outline'}
          onClick={() => toggle('outline')}><FileIcon name="outline" /></button>}
        {!rail && <button className="action file-tool notes-toggle" aria-label="Notes" aria-description={noteHint} aria-controls="notes" aria-expanded={panel === 'notes'}
          aria-keyshortcuts="F9" data-hint={noteHint ? 'Notes · F9 · ' + noteHint : 'Notes · F9'} data-status={noteStatus}
          onClick={() => toggle('notes')}><FileIcon name="notes" /></button>}
      </>}
      {actions(workspace, !distractionFree && workspace.canInspect && <button className="action" aria-controls="context" aria-expanded={panel === 'context'}
          aria-keyshortcuts="F8" data-hint="Context · F8" onClick={() => toggle('context')}>Context</button>, rail)}
      {distractionFree && <button className="action exit-reading" aria-label="Exit distraction-free mode"
        title="Exit distraction-free mode" onMouseDown={event => event.preventDefault()}
        onClick={workspace.toggleDistractionFree}>Exit</button>}
    </header>
  )
}
