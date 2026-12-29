import { createContext, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'

const messages = {
  unchanged: 'No external changes detected.',
  modified: 'The file changed on disk. Your editor text is unchanged.',
  replaced: 'Another file replaced the original at this path.',
  missing: 'The file is missing from disk. Your editor text is still available.',
  unavailable: 'Couldn’t check the file on disk.',
}

type Status = keyof typeof messages
type Request = { manual: boolean; review?: AbortSignal }

async function readStatus(path: string): Promise<Status> {
  try {
    const value = await invoke<Status>('check_active_disk', { path })
    return typeof value === 'string' && Object.hasOwn(messages, value) ? value : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

export function useDiskStatus(path: string | undefined, busy: boolean, report: (message: string) => void) {
  const [status, setStatus] = useState<Status>()
  const [baseline, setBaseline] = useState<Status | 'checking'>()
  const [checking, setChecking] = useState(false)
  const reading = useRef<Promise<Status> | null>(null)
  const pending = useRef<Request | null>(null)
  const deferred = useRef(false)

  function invalidate() {
    pending.current = null
    setBaseline(undefined)
    setChecking(false)
  }

  function saved() {
    invalidate()
    setStatus(undefined)
  }

  function dismiss() {
    deferred.current = false
    saved()
  }

  async function check(manual: boolean, review?: AbortSignal) {
    if (!path) return
    if (busy) {
      deferred.current = true
      return
    }
    if (manual) setChecking(true)
    if (pending.current && !pending.current.review?.aborted) {
      if (!review) pending.current.review = undefined
      pending.current.manual ||= manual
      return
    }
    const request: Request = { manual, review }
    setBaseline('checking')
    pending.current = request
    if (reading.current) await reading.current
    if (pending.current !== request || request.review?.aborted) return
    reading.current = readStatus(path)
    const result = await reading.current
    reading.current = null
    if (pending.current !== request) return
    pending.current = null
    if (request.review?.aborted) return
    setBaseline(result)
    if (request.review && !status) return
    setChecking(false)
    setStatus(result === 'unchanged' && !request.manual ? undefined : result)
  }

  const focused = useEffectEvent(() => { void check(false) })

  useLayoutEffect(() => {
    if (!busy && deferred.current) {
      deferred.current = false
      focused()
    }
  }, [busy])

  useEffect(() => {
    if (!isTauri()) return
    const listener = getCurrentWindow().onFocusChanged(({ payload }) => {
      if (payload) focused()
    })
    listener.catch(() => report('Automatic disk checks unavailable. Use Check for external changes in Commands.'))
    return () => {
      pending.current = null
      void listener.then(unlisten => unlisten(), () => {})
    }
  }, [report])

  return {
    review: {
      path, busy, baseline,
      ensure(signal: AbortSignal) {
        if (!busy) void check(false, signal)
      },
    },
    message: checking ? 'Checking for external changes…' : status && messages[status],
    compare: status === 'modified' || status === 'replaced',
    retry: status === 'missing' || status === 'unavailable',
    checking, dismiss, invalidate, saved, check: () => check(true),
  }
}

export type DiskStatus = ReturnType<typeof useDiskStatus>

export const DiskReview = createContext<DiskStatus['review'] | null>(null)
