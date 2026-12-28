import { invoke } from '@tauri-apps/api/core'
import { useLayoutEffect, useRef, useState } from 'react'
import type { Level } from './editor/reading'

type Snapshot = { revision: string; level: Level | null }
type State = {
  id: string
  snapshot?: Snapshot
  status: 'loading' | 'saving' | 'ready' | 'loadFailed' | 'saveFailed'
}

async function request(id: string, update?: Snapshot) {
  const result = update
    ? await invoke<Snapshot>('save_workspace_level', { id, ...update })
    : await invoke<Snapshot>('load_workspace_level', { id })
  if (typeof result?.revision !== 'string' || !result.revision ||
    ![null, 1, 2, 3, 4].includes(result.level) || (update && result.level !== update.level)) {
    throw Error('Invalid workspace level')
  }
  return { revision: result.revision, level: result.level }
}

export type WorkspaceLevel = NonNullable<ReturnType<typeof useWorkspaceLevel>>

export function useWorkspaceLevel(id?: string) {
  const [state, setState] = useState<State>()
  const operation = useRef<{ id: string; pending: Promise<void> } | undefined>(undefined)

  function refresh(id: string, previous?: Snapshot, update?: Snapshot) {
    setState({ id, snapshot: previous, status: update ? 'saving' : 'loading' })
    const pending = request(id, update).then(
      snapshot => {
        if (operation.current?.pending === pending) setState({ id, snapshot, status: 'ready' })
      },
      () => {
        if (operation.current?.pending === pending) {
          setState({ id, snapshot: previous, status: update ? 'saveFailed' : 'loadFailed' })
        }
      },
    )
    operation.current = { id, pending }
  }

  useLayoutEffect(() => {
    if (id) refresh(id)
    return () => { operation.current = undefined }
  }, [id])

  if (!id) return
  const { snapshot, status } = state?.id === id ? state : { snapshot: undefined, status: 'loading' }
  return {
    id, level: snapshot?.level ?? null, status,
    async wait() {
      const grant = operation.current
      if (grant?.id !== id) throw Error('The workspace has changed.')
      await grant.pending
      if (operation.current !== grant) throw Error('Workspace preferences changed. Try opening again.')
    },
    reload: () => refresh(id, snapshot),
    save(level: Level | null) {
      if (status !== 'ready' || !snapshot || level === snapshot.level) return
      refresh(id, snapshot, { revision: snapshot.revision, level })
    },
  }
}
