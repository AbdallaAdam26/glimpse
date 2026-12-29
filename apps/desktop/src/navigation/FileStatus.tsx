import { createContext, useContext, type ReactNode } from 'react'

type State = {
  dirty: boolean
  busy: string | null
  readOnly: boolean
}

export const FileState = createContext<State>({ dirty: false, busy: null, readOnly: false })

export function FileStatus({ children }: { children: ReactNode }) {
  const { dirty, busy, readOnly } = useContext(FileState)
  const label = busy ? busy + '…' : dirty ? 'Unsaved' : readOnly ? '' : 'Saved'
  return <>
    <span className="file-mark" data-dirty={dirty || undefined} aria-hidden="true" title="" />
    {children}
    <span className="status" role="status" aria-atomic="true" aria-hidden={busy === 'Copying' || undefined}
      data-active={!!busy && busy !== 'Copying' || undefined}>{label}</span>
  </>
}
