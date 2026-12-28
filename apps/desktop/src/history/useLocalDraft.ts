import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'

export type Snapshot = { revision: string } & ({ text: string; savedAt: number } | { text: null; savedAt: null })

export const draftLimit = 2 * 1024 * 1024
export const byteCount = (text: string) => new TextEncoder().encode(text).byteLength

function checked(value: Snapshot) {
  if (typeof value?.revision === 'string' && (
    (value.text === null && value.savedAt === null) ||
    (typeof value.text === 'string' && Number.isSafeInteger(value.savedAt) && Number.isFinite(new Date(value.savedAt).getTime()))
  )) return value
  throw Error('Invalid local draft response.')
}

export function useLocalDraft(path: string, kind: 'checkpoint' | 'recovery') {
  const active = useRef(false)
  useLayoutEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<'saved' | 'cleared'>()
  const writing = useRef(false)

  useEffect(() => {
    let active = true
    invoke<Snapshot>('load_' + kind, { path }).then(checked).then(value => {
      if (active) setSnapshot(value)
    }, reason => {
      if (active) setError('Couldn’t load ' + kind + '. ' + String(reason))
    })
    return () => { active = false }
  }, [path, kind, attempt])

  function reload() {
    setError('')
    setSnapshot(undefined)
    setResult(undefined)
    setAttempt(value => value + 1)
  }

  const write = useCallback(async (text: string | null) => {
    if (!active.current || !snapshot || writing.current || error) return
    writing.current = true
    setBusy(true)
    const { revision } = snapshot
    try {
      const next = checked(text === null
        ? await invoke<Snapshot>('clear_' + kind, { path, revision })
        : await invoke<Snapshot>('save_' + kind, { path, revision, text }))
      if (!active.current) return
      if (next.text !== text) throw Error('Unexpected local draft response.')
      setSnapshot(next)
      setResult(text === null ? 'cleared' : 'saved')
    } catch (reason) {
      if (active.current) setError((text === null ? 'Couldn’t clear ' : 'Couldn’t save ') + kind + '. ' + String(reason))
    } finally {
      writing.current = false
      if (active.current) setBusy(false)
    }
  }, [snapshot, error, kind, path])

  return { snapshot, busy, error, result, reload, write }
}
