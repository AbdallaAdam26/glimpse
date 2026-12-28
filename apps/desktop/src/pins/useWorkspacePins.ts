import { useEffect, useRef, useState } from 'react'
import type { ReadingPosition } from '../editor/readingPosition'
import { pinLimit as limit, type Pin } from './pinSnapshot'

function pin(path: string, position?: ReadingPosition, skipInitial = false) {
  return {
    path,
    read: () => position,
    remember({ line, column, level }: ReadingPosition) {
      if (skipInitial) skipInitial = false
      else position = { line, column, level }
    },
  }
}

type Session = { id?: string; items: ReturnType<typeof pin>[] }
type Open = (id: string, relativePath: string) => Promise<boolean>
export type PinCommand = { pinned: boolean; toggle: () => void }
export type WorkspacePins = ReturnType<typeof useWorkspacePins>

export function useWorkspacePins(id: string | undefined, path: string | undefined, open: Open, disabled: boolean) {
  const opening = useRef(false)
  const [session, setSession] = useState<Session>({ id, items: [] })
  const [managing, manage] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => setError(''), [path])
  if (session.id !== id) {
    manage(false)
    setSession({ id, items: [] })
    setError('')
  }
  const { items } = session
  const active = items.find(item => item.path === path)

  function remove(target: string) {
    setSession({ id, items: items.filter(item => item.path !== target) })
    setError('')
  }

  function toggle() {
    if (!id || !path || disabled) return
    if (active) return remove(path)
    if (items.length >= limit) return setError(`Unpin a file first. This workspace has all ${limit} pins in use.`)
    setSession({ id, items: [...items, pin(path)] })
    setError('')
  }

  function restore(pins: Pin[]) {
    const restored = pins.map(item => pin(item.path, item.position, !active && item.path === path && !!item.position))
    setSession(current => current.id === id ? { id, items: restored } : current)
    setError('')
  }

  function snapshot(): Pin[] {
    return items.map(item => {
      const position = item.read()
      return position ? { path: item.path, position } : { path: item.path }
    })
  }

  async function select(target: string) {
    if (!id || disabled || opening.current || target === path) return
    opening.current = true
    setError('')
    try {
      await open(id, target)
    } catch (reason) {
      setError(`Couldn’t open ${target}. ${reason}`)
    } finally {
      opening.current = false
    }
  }

  return {
    paths: items.map(item => item.path), active, disabled, select, remove, error,
    dismiss: () => setError(''),
    manage: id && !disabled ? () => manage(true) : undefined,
    manager: managing && id ? { id, snapshot, restore, close: () => manage(false) } : undefined,
    command: path ? { pinned: !!active, toggle } : undefined,
  }
}
