import { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { readDefinition, type SymbolImport } from '../context/peek'
import type { WorkspaceFile } from '../search/search'
import { definitionSnapshot, type Destination, type Request } from './readReference'

export const OpenReference = createContext<((destination: Destination) => void) | null>(null)

export function useReference(workspace: WorkspaceFile | undefined, path: string) {
  const [request, setRequest] = useState<Request>()
  const [choosing, setChoosing] = useState(false)
  const sequence = useRef(0)
  const pending = useRef<number | undefined>(undefined)
  const settled = useCallback((id: number) => {
    if (pending.current === id) pending.current = undefined
  }, [])

  const { id, relativePath } = workspace ?? {}
  useLayoutEffect(() => {
    if (!id) {
      close()
      setChoosing(false)
    }
  }, [id])

  const openImport = useMemo(() => {
    if (!id || !relativePath) return
    return async (item: SymbolImport, signal: AbortSignal) => {
      const requestId = ++sequence.current
      const stale = () => signal.aborted || requestId !== sequence.current
      try {
        const result = await readDefinition({ id, relativePath }, path, item, signal)
        if (stale() || !result.range) return
        const { imported, specifier } = item
        const initial = await definitionSnapshot(result, imported, requestId, signal)
        if (stale()) return
        pending.current = undefined
        setRequest({ requestId, initial, destination: {
          kind: 'definition', relativePath: result.relativePath, modulePath: result.modulePath, viaPath: result.viaPath, imported, specifier,
        } })
      } catch {
        return
      }
    }
  }, [id, relativePath, path])

  function choose(value: boolean) {
    if (value) sequence.current++
    setChoosing(value)
  }

  function open(destination: Destination) {
    const requestId = ++sequence.current
    pending.current = destination.kind === 'file' ? undefined : requestId
    setRequest({ destination, requestId })
  }

  function close() {
    sequence.current++
    pending.current = undefined
    setRequest(undefined)
  }

  function invalidate() {
    if (pending.current !== undefined) close()
  }

  return { request, open, openImport, choosing, choose, close, settled, invalidate }
}

export function ReferenceLink({ destination }: { destination: Destination }) {
  const open = useContext(OpenReference)
  if (!open) return null
  const detail = destination.relativePath + (destination.kind === 'caller'
    ? ', line ' + destination.line + ', column ' + destination.column : '')
  return <button className="action reference-link" aria-label={'Open in reference · ' + detail}
    onClick={() => open(destination)}>Open in reference</button>
}
