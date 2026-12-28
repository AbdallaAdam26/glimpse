import { useRef, useState } from 'react'
import type { Field, Settings, Theme } from './palette'

export function useDraft(saved: Settings) {
  const [past, setPast] = useState<Settings[]>([])
  const [future, setFuture] = useState<Settings[]>([])
  const [draft, setDraft] = useState<Settings>()
  const current = draft ?? saved
  const editing = useRef<Field | undefined>(undefined)

  function finish() {
    editing.current = undefined
  }

  function change(next: Settings, field?: Field) {
    if (!field || editing.current !== field) setPast([...past.slice(-99), current])
    editing.current = field
    setDraft(next)
    setFuture([])
  }

  function color(theme: Theme, field: Field, value?: string) {
    const palette = { ...current[theme] }
    if (value === undefined) delete palette[field]
    else palette[field] = value
    change({ ...current, [theme]: palette }, value === undefined ? undefined : field)
  }

  function undo() {
    finish()
    if (!past.length) return
    setFuture([current, ...future])
    setDraft(past.at(-1))
    setPast(past.slice(0, -1))
  }

  function redo() {
    finish()
    if (!future.length) return
    setPast([...past, current])
    setDraft(future[0])
    setFuture(future.slice(1))
  }

  return { current, change, color, finish, undo, redo, canUndo: !!past.length, canRedo: !!future.length }
}
