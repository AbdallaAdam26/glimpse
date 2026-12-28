import { useEffect, useState } from 'react'
import type { NoteAnchor } from '../editor/noteAnchor'

export function useNoteCaret(visible: boolean, text: string, onChange: (text: string) => void) {
  const [caret, setCaret] = useState<NoteAnchor | null>(null)
  const [waiting, setWaiting] = useState(false)

  useEffect(() => {
    if (!visible) {
      setCaret(null)
      setWaiting(false)
    } else if (waiting) {
      const timer = setTimeout(() => setWaiting(false), 300)
      return () => clearTimeout(timer)
    }
  }, [visible, waiting, text])

  function change(next: string) {
    if (next.length > 64000) {
      setWaiting(true)
      setCaret(null)
    }
    onChange(next)
  }

  return { caret, change, onAnchorChange: visible && !waiting ? setCaret : undefined }
}
