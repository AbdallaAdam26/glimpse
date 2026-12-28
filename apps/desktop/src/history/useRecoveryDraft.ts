import { useLayoutEffect, useState } from 'react'
import { byteCount, draftLimit, useLocalDraft } from './useLocalDraft'

export function useRecoveryDraft(path: string, buffer: string, dirty: boolean, paused: boolean) {
  const { snapshot, busy, error, result, reload, write } = useLocalDraft(path, 'recovery')
  const [enabled, setEnabled] = useState(false)
  const [oversized, setOversized] = useState(false)
  const [dismissed, dismiss] = useState('')
  const pending = enabled && dirty && snapshot && buffer !== snapshot.text

  useLayoutEffect(() => {
    if (!pending || paused || busy || error) return
    const timer = window.setTimeout(() => {
      if (byteCount(buffer) > draftLimit) {
        setOversized(true)
        setEnabled(false)
      } else void write(buffer)
    }, 1200)
    return () => window.clearTimeout(timer)
  }, [pending, buffer, paused, busy, error, write])

  function toggle(on: boolean) {
    setOversized(false)
    setEnabled(on)
    dismiss('')
  }

  function clear() {
    toggle(false)
    return write(null)
  }

  const warning = error ? 'Recovery unavailable' : oversized ? 'Recovery paused · over 2 MiB'
    : !result && snapshot?.text != null && !enabled ? 'Recovery draft available' : ''

  return {
    snapshot, busy, error, result, oversized, enabled: enabled && !error, toggle, clear,
    reload: () => { toggle(false); reload() },
    notice: warning !== dismissed ? warning : '',
    dismiss: () => dismiss(warning),
  }
}

export type RecoveryState = ReturnType<typeof useRecoveryDraft>
