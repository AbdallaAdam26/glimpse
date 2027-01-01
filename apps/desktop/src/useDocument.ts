import { invoke, isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { Kept } from './code/CodeView'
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
  /** What the editor left behind when another tab came forward: undo history, folds, caret and scroll. */
  kept: { current?: Kept }
  used: number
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

const tabLimit = 30

export type Answer = 'keep' | 'discard' | 'save'

export const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path
export const unsaved = (doc: OpenDoc) => doc.text !== doc.original

export function useDocument(folder: string | undefined, currentLine: () => number) {
  const [tabs, setTabs] = useState<{ docs: OpenDoc[]; active?: number }>({ docs: [] })
  const [busy, setBusy] = useState(false)
  const [replacing, setReplacing] = useState(0)
  const [notice, setNotice] = useState<Notice>()
  const [asking, setAsking] = useState<{ action: string; names: string[]; save: boolean; answer: (answer: Answer) => void }>()
  const [trail, setTrail] = useState<{ visits: Visit[]; index: number }>({ visits: [], index: -1 })
  const working = useRef(false)
  const ids = useRef(0)
  const uses = useRef(0)
  const showing = useRef<string>(undefined)
  const { docs } = tabs
  const doc = docs.find(item => item.id === tabs.active) ?? null

  useEffect(() => { showing.current = doc?.path }, [doc?.path])
  useEffect(() => setTrail({ visits: [], index: -1 }), [folder])

  function ask(action: string, about: OpenDoc[], save = false) {
    if (!about.length) return Promise.resolve<Answer>('discard')
    return new Promise<Answer>(resolve => setAsking({
      action, save, names: about.map(item => fileName(item.path)),
      answer(answer) { setAsking(undefined); resolve(answer) },
    }))
  }

  const confirmDiscard = async (action: string) => await ask(action, docs.filter(unsaved)) === 'discard'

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

  const edit = (id: number, change: (doc: OpenDoc) => Partial<OpenDoc>) =>
    setTabs(current => ({ ...current, docs: current.docs.map(item => item.id === id ? { ...item, ...change(item) } : item) }))

  /** Puts a file that was just read beside the current tab, or in place of its older version. */
  function show({ path, text }: DiskFile, relativePath?: string, target?: Target) {
    const next: OpenDoc = {
      id: ++ids.current, path, text, original: text, initialText: text, relativePath, target, kept: {}, used: ++uses.current,
    }
    setTabs(({ docs, active }) => {
      const same = docs.findIndex(item => item.path === path)
      const at = same < 0 ? docs.findIndex(item => item.id === active) + 1 : same
      return { active: next.id, docs: [...docs.slice(0, at), next, ...docs.slice(same < 0 ? at : at + 1)] }
    })
    setNotice(undefined)
  }

  /** Brings an open tab forward. */
  async function activate(next: OpenDoc, target?: Target) {
    if (next.id !== doc?.id) {
      const switched = await hold(() => operate('Couldn’t switch to ' + fileName(next.path) + '.', async () => {
        await invoke('switch_file', { path: next.path })
        setTabs(current => ({ ...current, active: next.id }))
        setNotice(undefined)
        return true
      }))
      if (!switched) return false
      showing.current = next.path
      void checkDisk(next.path)
    }
    edit(next.id, () => ({ used: ++uses.current, ...(target && { target: { ...target } }) }))
    return true
  }

  /** Makes room by closing the tab that was left alone the longest. Unsaved ones always stay. */
  async function makeRoom() {
    if (docs.length < tabLimit) return
    const [oldest] = docs.filter(item => item.id !== doc?.id && !unsaved(item)).sort((a, b) => a.used - b.used)
    if (!oldest) return
    await invoke('close_file', { path: oldest.path })
    setTabs(current => ({ ...current, docs: current.docs.filter(item => item.id !== oldest.id) }))
  }

  async function load(relativePath: string, target?: Target) {
    if (!folder || working.current) return false
    const already = docs.find(item => item.relativePath === relativePath)
    if (already) return activate(already, target)
    return hold(async () => {
      const file = await operate('Couldn’t open ' + relativePath + '.', async () => {
        await makeRoom()
        return invoke<DiskFile>('open_workspace_file', { id: folder, relativePath })
      })
      if (file) show(file, relativePath, target)
      return !!file
    })
  }

  async function open(relativePath: string, target?: Target) {
    const from = doc?.relativePath ? { relativePath: doc.relativePath, line: currentLine() } : undefined
    if (from?.relativePath === relativePath && !target) return
    if (!await load(relativePath, target)) return
    setTrail(({ visits, index }) => {
      const kept = visits.slice(0, from ? Math.max(0, index) : index + 1)
      if (from) kept.push(from)
      const next = [...kept, { relativePath, line: target?.line ?? 1 }].slice(-50)
      return { visits: next, index: next.length - 1 }
    })
  }

  async function step(by: -1 | 1) {
    const visit = trail.visits[trail.index + by]
    if (!visit) return
    const line = doc ? currentLine() : undefined
    if (!await load(visit.relativePath, { line: visit.line })) return
    setTrail(({ visits, index }) => ({
      index: index + by,
      visits: visits.map((item, at) => at === index && line ? { ...item, line } : item),
    }))
  }

  async function select(id: number) {
    const next = docs.find(item => item.id === id)
    if (!next || next.id === doc?.id) return
    if (next.relativePath) await open(next.relativePath)
    else await activate(next)
  }

  /** Steps to the tab on the left or right, going round at the ends. */
  function cycle(by: -1 | 1) {
    const at = docs.findIndex(item => item.id === doc?.id)
    const next = docs.at((at + by) % docs.length)
    if (next) void select(next.id)
  }

  async function close(id = doc?.id) {
    const closing = docs.find(item => item.id === id)
    if (!closing || working.current) return
    let front = closing.id === doc?.id
    if (unsaved(closing)) {
      // The reader sees what they are about to lose.
      if (!await activate(closing)) return
      front = true
      const answer = await ask('Discard and close', [closing], true)
      if (answer === 'keep' || answer === 'save' && !await write(closing)) return
    }
    const at = docs.indexOf(closing)
    const next = front ? docs[at + 1] ?? docs[at - 1] : undefined
    await hold(() => operate('Couldn’t close ' + fileName(closing.path) + '.', async () => {
      if (next) await invoke('switch_file', { path: next.path })
      await invoke('close_file', { path: closing.path })
      setTabs(current => ({
        active: front ? next?.id : current.active, docs: current.docs.filter(item => item.id !== closing.id),
      }))
      if (front) setNotice(undefined)
    }))
    if (!next) return
    showing.current = next.path
    void checkDisk(next.path)
  }

  /** Closes every tab, once the reader has agreed to lose what isn't saved. */
  async function closeAll() {
    await invoke('close_file', { path: null })
    setTabs({ docs: [] })
    setNotice(undefined)
  }

  /** Changes the folder itself, and answers with what went wrong, if anything did. */
  async function alter(action: () => Promise<void>): Promise<string | undefined> {
    if (working.current) return 'Glimpse is still working on another file. Try again.'
    working.current = true
    setBusy(true)
    try {
      await hold(action)
    } catch (reason) {
      return String(reason)
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  async function create(parent: string, name: string, directory: boolean) {
    let made = ''
    const problem = await alter(async () => { made = await invoke<string>('create_entry', { id: folder, parent, name, directory }) })
    if (!problem && !directory) await open(made)
    return problem
  }

  const within = (path: string | undefined, entry: string) => path === entry || !!path?.startsWith(entry + '/')

  function rename(from: string, name: string) {
    return alter(async () => {
      const { relativePath, open } = await invoke<{ relativePath: string; open: Array<{ from: string; path: string; relativePath?: string }> }>(
        'rename_entry', { id: folder, relativePath: from, name })
      const now = new Map(open.map(item => [item.from, item]))
      // A new name can mean another language, so the editor starts afresh. What it kept brings back the edits and undo.
      const renamed = new Map(docs.filter(item => now.has(item.path)).map(item => [item.id, ++ids.current]))
      setTabs(current => ({
        active: renamed.get(current.active!) ?? current.active,
        docs: current.docs.map(item => {
          const to = now.get(item.path)
          return to ? { ...item, id: renamed.get(item.id) ?? item.id, path: to.path, relativePath: to.relativePath ?? undefined } : item
        }),
      }))
      setTrail(({ visits, index }) => ({
        index, visits: visits.map(visit => within(visit.relativePath, from)
          ? { ...visit, relativePath: relativePath + visit.relativePath.slice(from.length) } : visit),
      }))
    })
  }

  function trash(entry: string) {
    return alter(async () => {
      const gone = new Set(await invoke<string[]>('trash_entry', { id: folder, relativePath: entry }))
      const left = docs.filter(item => !gone.has(item.path))
      let active = doc?.id
      if (doc && gone.has(doc.path)) {
        const at = docs.indexOf(doc)
        const next = docs.slice(at).find(item => left.includes(item)) ?? left.at(-1)
        if (next) await invoke('switch_file', { path: next.path })
        active = next?.id
      }
      setTabs(current => ({ active, docs: current.docs.filter(item => !gone.has(item.path)) }))
      setTrail(({ visits, index }) => ({
        index: visits.slice(0, index + 1).filter(visit => !within(visit.relativePath, entry)).length - 1,
        visits: visits.filter(visit => !within(visit.relativePath, entry)),
      }))
      setNotice(undefined)
    })
  }

  const unsavedIn = (entry: string) => docs.filter(item => within(item.relativePath, entry) && unsaved(item)).length

  async function openFile() {
    return hold(async () => {
      const file = await operate('Couldn’t open that file.', () => invoke<DiskFile | null>('open_file'))
      if (file) show(file)
      return !!file
    })
  }

  async function write({ id, path, original, text }: OpenDoc) {
    return operate('Couldn’t save.', async () => {
      await invoke('save_file', { path, original, text })
      edit(id, () => ({ original: text }))
      setNotice(undefined)
      return true
    })
  }

  async function save() {
    if (!doc || !unsaved(doc)) return
    await write(doc)
    void checkDisk(doc.path)
  }

  async function saveCopy() {
    if (!doc) return
    const { path, text } = doc
    const written = await operate('Couldn’t save a copy.', () => invoke<boolean>('save_copy', { path, text }))
    if (written) setNotice({ text: 'Copy saved. You are still editing the original.' })
  }

  async function reload() {
    if (!doc || await ask('Discard and reload', unsaved(doc) ? [doc] : []) !== 'discard') return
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
      if (showing.current !== path) return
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
    setTabs(current => ({ ...current, docs: current.docs.map(item => item.id === id ? { ...item, text } : item) }))
  }, [])

  return {
    docs, doc, dirty: !!doc && unsaved(doc), busy, notice, asking, hold, locked: replacing > 0,
    change, create, rename, trash, unsavedIn, open, openFile, select, cycle, close, closeAll, save, saveCopy, reload, confirmDiscard,
    report: (text: string) => setNotice({ failed: true, text }),
    tell: (text: string) => setNotice({ text }),
    dismiss: () => setNotice(undefined),
    back: trail.index > 0 ? () => void step(-1) : undefined,
    forward: trail.index < trail.visits.length - 1 ? () => void step(1) : undefined,
  }
}
