import { useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { connectionAttempt, disconnect, goError, session, sessionEnded, type ConnectionInput, type GoSession } from './goSession'

type Operation = 'Checking session' | 'Connecting' | 'Disconnecting'
type View = { active?: GoSession | null; operation?: Operation; error?: string }
type Task = { owner: symbol; attempt?: ReturnType<typeof connectionAttempt> }

const listeners = new Set<() => void>()
let view: View = {}
let task: Task | undefined

function publish(next: View) {
  view = next
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (!listeners.size && view.operation === 'Checking session') task = undefined
    if (!listeners.size && !task) view = {}
  }
}

async function run(owner: symbol, operation: Operation, input?: ConnectionInput) {
  const cancelling = operation === 'Disconnecting' && task?.attempt
  if (task && !cancelling) return
  const current = { owner, attempt: input && connectionAttempt() }
  task = current
  publish({ operation, active: operation === 'Checking session' ? view.active : undefined })
  try {
    let active: GoSession | null = null
    if (cancelling) await cancelling.cancel()
    else if (operation === 'Disconnecting') await disconnect()
    else if (current.attempt && input) active = await current.attempt.connect(input)
    else active = await session()
    if (task === current) publish({ active })
    else await current.attempt?.cancel()
  } catch (reason) {
    if (task !== current) return
    publish({
      active: input && sessionEnded(reason) ? null : undefined,
      error: operation === 'Disconnecting' ? 'Disconnect not confirmed. Check the session before continuing.' : goError(reason),
    })
  } finally {
    if (task === current) task = undefined
  }
}

export function useGoSession() {
  const owner = useRef(Symbol())
  const state = useSyncExternalStore(subscribe, () => view)
  useLayoutEffect(() => {
    const id = owner.current
    void run(id, 'Checking session')
    return () => {
      if (task?.owner === id && task.attempt) void run(id, 'Disconnecting')
    }
  }, [])
  return {
    ...state,
    run: (op: Operation, input?: ConnectionInput) => run(owner.current, op, input),
    expire(reason: unknown) {
      if (!state.active || state.active.sessionId !== view.active?.sessionId) return
      task = undefined
      publish({ active: null, error: goError(reason) })
    },
    clearError() {
      if (view.error) publish({ ...view, error: undefined })
    },
  }
}
