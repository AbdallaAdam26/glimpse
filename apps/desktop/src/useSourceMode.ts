import { useEffect, useRef, useState } from 'react'
import { invoke, isTauri } from '@tauri-apps/api/core'

type Mode = 'checking' | 'changing' | 'locked' | 'editable' | 'unknown'

export function useSourceMode() {
  const [mode, setMode] = useState<Mode>(() => isTauri() ? 'checking' : 'editable')
  const [error, setError] = useState('')
  const requested = useRef(false)
  const changing = useRef(false)

  function confirm(value: boolean) {
    if (typeof value !== 'boolean') throw Error('Invalid source mode.')
    setMode(value ? 'locked' : 'editable')
  }

  function unavailable() {
    setMode('unknown')
    setError('Couldn’t confirm source mode. Editing is blocked until you choose a mode.')
  }

  useEffect(() => {
    if (!isTauri()) return
    let active = true
    invoke<boolean>('get_source_read_only').then(value => {
      if (active && !requested.current) confirm(value)
    }).catch(() => {
      if (active && !requested.current) unavailable()
    })
    return () => { active = false }
  }, [])

  async function choose(readOnly: boolean) {
    if (changing.current) return
    changing.current = requested.current = true
    setMode('changing')
    setError('')
    try {
      const confirmed = await invoke<boolean>('set_source_read_only', { readOnly })
      confirm(confirmed)
      if (confirmed !== readOnly) setError(confirmed ? 'Source remains read-only.' : 'Source is still editable.')
    } catch {
      unavailable()
    } finally {
      changing.current = false
    }
  }

  return { mode, readOnly: mode !== 'editable', choose, error, dismiss: () => setError('') }
}

export type SourceMode = ReturnType<typeof useSourceMode>
