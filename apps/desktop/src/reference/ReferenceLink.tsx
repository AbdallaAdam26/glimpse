import { createContext, useCallback, useContext, useRef, useState } from 'react'
import type { Destination, Request } from './readReference'

export const OpenReference = createContext<((destination: Destination) => void) | null>(null)

export function useReference() {
  const [request, setRequest] = useState<Request>()
  const [choosing, choose] = useState(false)
  const sequence = useRef(0)
  const pending = useRef<number | undefined>(undefined)
  const settled = useCallback((id: number) => {
    if (pending.current === id) pending.current = undefined
  }, [])

  function open(destination: Destination) {
    const requestId = ++sequence.current
    pending.current = destination.kind === 'file' ? undefined : requestId
    setRequest({ destination, requestId })
  }

  function close() {
    pending.current = undefined
    setRequest(undefined)
  }

  function invalidate() {
    if (pending.current !== undefined) close()
  }

  return { request, open, choosing, choose, close, settled, invalidate }
}

export function ReferenceLink({ destination }: { destination: Destination }) {
  const open = useContext(OpenReference)
  if (!open) return null
  const detail = destination.relativePath + (destination.kind === 'caller'
    ? ', line ' + destination.line + ', column ' + destination.column : '')
  return <button className="action reference-link" aria-label={'Open in reference · ' + detail}
    onClick={() => open(destination)}>Open in reference</button>
}
