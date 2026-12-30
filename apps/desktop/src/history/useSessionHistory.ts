import { useLayoutEffect, useRef, useState } from 'react'
import type { RestoreRequest } from '../editor/restoreRevision'

type Destination = 'Git' | 'Local revisions'
type Session = { initial?: Destination; restore?: RestoreRequest; error?: string; restored?: boolean }

export function useSessionHistory(readOnly: boolean, focus: () => void) {
  const next = useRef(0)
  const [session, setSession] = useState<Session>()

  useLayoutEffect(() => {
    if (session?.restored) {
      focus()
      setSession(undefined)
    }
  }, [session, focus])

  function apply(text: string, expected: string) {
    if (readOnly) return
    const requestId = ++next.current
    setSession(current => current && !current.restore ? { restore: { requestId, text, expected } } : current)
  }

  function onRestoreResult(requestId: number, reason?: string) {
    setSession(current => {
      if (current?.restore?.requestId !== requestId) return current
      return reason === undefined ? { restored: true } : { error: 'Couldn’t restore revision. ' + reason }
    })
  }

  return {
    open: !!session && !session.restored,
    show: () => setSession({}),
    openSection: (initial: Destination) => setSession({ initial }),
    editor: { restore: session?.restore, onRestoreResult },
    dialog: {
      initial: session?.initial, readOnly, apply, pending: !!session?.restore, error: session?.error,
      resetError: () => { if (session?.error) setSession({}) },
      close: () => setSession(undefined),
    },
  }
}
