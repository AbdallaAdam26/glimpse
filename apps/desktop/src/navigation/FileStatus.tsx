import { createContext, useContext, type ReactNode } from 'react'
import { modifier } from '../shortcuts'

type State = {
  projectName?: string
  opener?: ReactNode
  save?: (button: HTMLButtonElement) => void
  dirty: boolean
  busy: string | null
  readOnly: boolean
}

export const FileState = createContext<State>({ dirty: false, busy: null, readOnly: false })

export function FileStatus({ children }: { children: ReactNode }) {
  const { dirty, busy, readOnly, save } = useContext(FileState)
  const label = busy ? busy + '…' : dirty ? 'Unsaved' : readOnly ? '' : 'Saved'
  return <>
    {dirty && !readOnly && save
      ? <button className="file-mark save-file" data-dirty="" aria-label="Save" disabled={!!busy}
          aria-keyshortcuts="Meta+S Control+S" data-hint={'Save changes · ' + modifier + 'S'}
          onMouseDown={event => { if (document.activeElement?.matches('#primary-source .cm-content')) event.preventDefault() }}
          onClick={event => save(event.currentTarget)} />
      : <span className="file-mark" aria-hidden="true" title="" />}
    {children}
    <span className="status" role="status" aria-atomic="true" aria-hidden={busy === 'Copying' || undefined}
      data-active={!!busy && busy !== 'Copying' || undefined}>{label}</span>
  </>
}
