import { useState } from 'react'
import { invoke } from '@tauri-apps/api/core'

type File = { path: string; text: string }
export type SaveFailure = { path: string; reason: string }
type Feedback = { message: string; failed?: boolean }

export function useDiskRecovery(file: File | null, readOnly: boolean) {
  const [comparing, setComparing] = useState(false)
  const [copying, setCopying] = useState(false)
  const [feedback, setFeedback] = useState<Feedback>()
  const [failure, setFailure] = useState<SaveFailure>()

  function dismiss() {
    setFailure(undefined)
    setFeedback(undefined)
  }

  async function copy() {
    if (readOnly || !file || copying) return
    setCopying(true)
    setFeedback(undefined)
    try {
      const { path, text } = file
      const written = await invoke<boolean>('save_copy', { path, text })
      setFeedback({ message: written ? 'Copy saved. Still editing the original.' : 'Copy canceled.' })
    } catch (reason) {
      setFeedback({ failed: true, message: 'Couldn’t save a copy. ' + String(reason) })
    } finally {
      setCopying(false)
    }
  }

  return {
    readOnly, comparing, copying, feedback, failure, dismiss, copy,
    clearFeedback: () => setFeedback(undefined),
    compare() {
      setFeedback(undefined)
      setComparing(true)
    },
    close: () => setComparing(false),
    failed(error: SaveFailure) {
      setFeedback(undefined)
      setFailure(error)
    },
  }
}

export type Recovery = ReturnType<typeof useDiskRecovery>
