import { useEffect, useRef, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'

type Snapshot = { revision: string } & ({ text: string; savedAt: number } | { text: null; savedAt: null })

export const byteCount = (text: string) => new TextEncoder().encode(text).byteLength

function checked(value: Snapshot) {
  if (typeof value?.revision === 'string' && (
    (value.text === null && value.savedAt === null) ||
    (typeof value.text === 'string' && Number.isSafeInteger(value.savedAt) && Number.isFinite(new Date(value.savedAt).getTime()))
  )) return value
  throw Error('Invalid checkpoint response.')
}

export function useCheckpoint(path: string) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const writing = useRef(false)

  useEffect(() => {
    let active = true
    invoke<Snapshot>('load_checkpoint', { path }).then(checked).then(value => {
      if (active) setSnapshot(value)
    }, reason => {
      if (active) setError('Couldn’t load checkpoint. ' + String(reason))
    })
    return () => { active = false }
  }, [path, attempt])

  function reload() {
    setError('')
    setSnapshot(undefined)
    setMessage('')
    setAttempt(value => value + 1)
  }

  async function write(text: string | null) {
    if (!snapshot || writing.current || error) return
    writing.current = true
    setBusy(true)
    const { revision } = snapshot
    try {
      const next = checked(text === null
        ? await invoke<Snapshot>('clear_checkpoint', { path, revision })
        : await invoke<Snapshot>('save_checkpoint', { path, revision, text }))
      if (next.text !== text) throw Error('Unexpected checkpoint response.')
      setSnapshot(next)
      setMessage(text === null ? 'Checkpoint cleared.' : 'Checkpoint saved.')
    } catch (reason) {
      setError((text === null ? 'Couldn’t clear checkpoint. ' : 'Couldn’t save checkpoint. ') + String(reason))
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  return { snapshot, busy, error, message, reload, write }
}
