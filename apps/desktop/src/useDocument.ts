import { invoke, isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

export type Target = { line: number; column?: number }
export type OpenDoc = {
  id: number
  path: string
  text: string
  original: string
  initialText: string
  relativePath?: string
  target?: Target
}
type DiskFile = { path: string; text: string }
type Visit = { relativePath: string; line: number }
export type DiskState = 'modified' | 'replaced' | 'missing'
export type Notice = { text: string; disk?: DiskState; failed?: boolean }

const diskText: Record<DiskState, string> = {
  modified: 'This file changed on disk.',
  replaced: 'Another file has replaced this one on disk.',
  missing: 'This file is no longer on disk.',
}

export function useDocument(folder: string | undefined, currentLine: () => number) {
  const [doc, setDoc] = useState<OpenDoc | null>(null)
  const [busy, setBusy] = useState(false)
  const [replacing, setReplacing] = useState(0)
  const [notice, setNotice] = useState<Notice>()
  const [asking, setAsking] = useState<{ action: string; answer: (discard: boolean) => void }>()
  const [trail, setTrail] = useState<{ visits: Visit[]; index: number }>({ visits: [], index: -1 })
  const working = useRef(false)
  const ids = useRef(0)
  const dirty = !!doc && doc.text !== doc.original

  useEffect(() => setTrail({ visits: [], index: -1 }), [folder])

  function confirmDiscard(action: string) {
    if (!dirty) return Promise.resolve(true)
    return new Promise<boolean>(resolve => setAsking({
      action, answer(discard) { setAsking(undefined); resolve(discard) },
    }))
  }

  /** Runs one file operation at a time and reports what went wrong. */
  async function operate<T>(label: string, action: () => Promise<T>): Promise<T | undefined> {
    if (working.current) return
    working.current = true
    setBusy(true)
    try {
      return await action()
    } catch (reason) {
      setNotice({ failed: true, text: label + ' ' + String(reason) })
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  /** Stops typing while another document is on its way, so no edit can land in one about to be replaced. */
  async function hold<T>(action: () => Promise<T>) {
    flushSync(() => setReplacing(count => count + 1))
    try {
      return await action()
    } finally {
      setReplacing(count => count - 1)
    }
  }

  function show(file: DiskFile, relativePath?: string, target?: Target) {
    const { path, text } = file
    setDoc({ id: ++ids.current, path, text, original: text, initialText: text, relativePath, target })
    setNotice(undefined)
  }

  async function load(relativePath: string, target?: Target) {
    if (!folder || working.current) return false
    if (doc?.relativePath === relativePath) {
      if (target) setDoc(current => current && { ...current, target: { ...target } })
      return true
    }
    if (!await confirmDiscard('Discard and open')) return false
    return hold(async () => {
      const file = await operate('Couldn’t open ' + relativePath + '.', () =>
        invoke<DiskFile>('open_workspace_file', { id: folder, relativePath }))
      if (file) show(file, relativePath, target)
      return !!file
    })
  }

  async function open(relativePath: string, target?: Target) {
    const from = doc?.relativePath ? { relativePath: doc.relativePath, line: currentLine() } : undefined
    if (!await load(relativePath, target)) return
    setTrail(({ visits, index }) => {
      const kept = visits.slice(0, Math.max(0, index))
      if (from) kept.push(from)
      const next = [...kept, { relativePath, line: target?.line ?? 1 }].slice(-50)
      return { visits: next, index: next.length - 1 }
    })
  }

  async function step(by: -1 | 1) {
    const visit = trail.visits[trail.index + by]
    if (!visit || !doc) return
    const line = currentLine()
    if (!await load(visit.relativePath, { line: visit.line })) return
    setTrail(({ visits, index }) => ({
      index: index + by,
      visits: visits.map((item, at) => at === index ? { ...item, line } : item),
    }))
  }

  async function openFile() {
    if (!await confirmDiscard('Discard and open')) return false
    return hold(async () => {
      const file = await operate('Couldn’t open that file.', () => invoke<DiskFile | null>('open_file'))
      if (file) show(file)
      return !!file
    })
  }

  async function save() {
    if (!doc || !dirty) return
    const { path, original, text } = doc
    await operate('Couldn’t save.', async () => {
      await invoke('save_file', { path, original, text })
      setDoc(current => current && { ...current, original: text })
      setNotice(undefined)
    })
    void checkDisk(path)
  }

  async function saveCopy() {
    if (!doc) return
    const { path, text } = doc
    const written = await operate('Couldn’t save a copy.', () => invoke<boolean>('save_copy', { path, text }))
    if (written) setNotice({ text: 'Copy saved. You are still editing the original.' })
  }

  async function reload() {
    if (!doc || !await confirmDiscard('Discard and reload')) return
    const { path, original, relativePath } = doc
    const line = currentLine()
    await hold(async () => {
      const file = await operate('Couldn’t reload.', async () => {
        const reviewed = await invoke<string>('read_active_disk', { path })
        return invoke<DiskFile>('reload_active_file', {
          path, original, reviewed, workspaceId: relativePath ? folder : null, relativePath: relativePath ?? null,
        })
      })
      if (file) show(file, relativePath, { line })
    })
  }

  async function checkDisk(path: string) {
    if (working.current) return
    try {
      const state = await invoke<string>('check_active_disk', { path })
      if (state in diskText) setNotice({ text: diskText[state as DiskState], disk: state as DiskState })
      else if (state === 'unchanged') setNotice(current => current?.disk ? undefined : current)
    } catch {
      // Another file operation is running. The next window focus checks again.
    }
  }

  const focused = useEffectEvent(() => { if (doc) void checkDisk(doc.path) })
  const mayClose = useEffectEvent(() => !working.current && confirmDiscard('Discard and close'))

  useEffect(() => {
    if (!isTauri()) return
    const appWindow = getCurrentWindow()
    const listeners = [
      appWindow.onFocusChanged(({ payload }) => { if (payload) focused() }),
      appWindow.onCloseRequested(async event => { if (!await mayClose()) event.preventDefault() }),
    ]
    for (const listener of listeners) {
      listener.catch(() => setNotice({ failed: true, text: 'Unsaved-change protection is unavailable. Save before closing.' }))
    }
    return () => { for (const listener of listeners) void listener.then(stop => stop(), () => {}) }
  }, [])

  const change = useCallback((id: number, text: string) => {
    setDoc(current => current?.id === id ? { ...current, text } : current)
  }, [])

  return {
    doc, dirty, busy, notice, asking, hold, locked: replacing > 0, change, open, openFile, save, saveCopy, reload, confirmDiscard,
    close: () => { setDoc(null); setNotice(undefined) },
    report: (text: string) => setNotice({ failed: true, text }),
    dismiss: () => setNotice(undefined),
    back: trail.index > 0 ? () => void step(-1) : undefined,
    forward: trail.index < trail.visits.length - 1 ? () => void step(1) : undefined,
  }
}
