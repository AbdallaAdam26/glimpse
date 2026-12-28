import { useRef, useState } from 'react'
import { isCodeKey, withStyle, type CodeKey, type TokenStyle } from './tokenStyles'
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
    const next = { ...current, [theme]: palette }
    if (value === undefined) change(isCodeKey(field) ? withStyle(next, theme, field) : next)
    else change(next, field)
  }

  function style(theme: Theme, key: CodeKey, value: TokenStyle) {
    change(withStyle(current, theme, key, value))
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

  return { current, change, color, style, finish, undo, redo, canUndo: !!past.length, canRedo: !!future.length }
}
