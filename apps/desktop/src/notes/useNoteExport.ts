import { useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import type { Collection } from './model'

type Result = { collection: Collection; message: string; failed?: boolean }

export function useNoteExport(path: string, collection: Collection | undefined, blocked: boolean) {
  const [pending, setPending] = useState(false)
  const [result, setResult] = useState<Result>()

  async function run() {
    if (!collection?.notes.length || blocked || pending) return
    setPending(true)
    setResult(undefined)
    try {
      const saved = await invoke<boolean>('export_notes', { path, revision: collection.revision })
      setResult({ collection, message: saved ? 'Markdown exported.' : 'Export canceled.' })
    } catch (reason) {
      setResult({ collection, failed: true, message: 'Couldn’t export notes. ' + String(reason) })
    } finally {
      setPending(false)
    }
  }

  return { run, pending, blocked, result: result?.collection === collection && !blocked ? result : undefined }
}
