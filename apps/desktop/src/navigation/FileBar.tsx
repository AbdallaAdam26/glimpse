import type { KeyboardEvent, ReactNode } from 'react'
import type { OutlineItem } from '../editor/outline'
import { SymbolTrail } from './SymbolTrail'
import type { NoteStatus } from '../notes/model'
import type { Panel, WorkspaceActions } from './commands'

type Props = WorkspaceActions & {
  trail?: OutlineItem[]
  jump: (line: number) => void
  panel: Panel | null
  panelKey: (event: KeyboardEvent<HTMLElement>) => void
  busy: boolean
  noteStatus: NoteStatus
  actions: (workspace: WorkspaceActions) => ReactNode
}

export function FileBar({ trail, jump, panel, panelKey, busy, noteStatus, actions, ...workspace }: Props) {
  const { path, history, toggle } = workspace
  const name = path.split(/[\\/]/).pop() ?? path

  return (
    <header className="filebar" data-breadcrumbs={trail ? true : undefined} onKeyDown={panelKey}>
      <div className="filepath" title={path}>
        {!trail?.length && <span dir="rtl"><bdi>{path.slice(0, -name.length)}</bdi></span>}
        <strong>{name}</strong>
        {!!trail?.length && <SymbolTrail items={trail} jump={jump} />}
      </div>
      <button className="action" aria-controls="outline" aria-expanded={panel === 'outline'}
        onClick={() => toggle('outline')}>Outline</button>
      {workspace.canInspect && <button className="action" aria-controls="context" aria-expanded={panel === 'context'}
        aria-keyshortcuts="F8" title="Block context (F8)" onClick={() => toggle('context')}>Context</button>}
      <button className="action notes-toggle" aria-controls="notes" aria-expanded={panel === 'notes'}
        aria-keyshortcuts="F9" title="Local notes (F9)" data-status={noteStatus}
        onClick={() => toggle('notes')}>Notes</button>
      <button className="action" disabled={!!busy} aria-haspopup="dialog"
        onClick={history}>History</button>
      {actions(workspace)}
    </header>
  )
}
