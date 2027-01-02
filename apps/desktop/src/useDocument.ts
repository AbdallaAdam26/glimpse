import { invoke, isTauri } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { Kept } from './code/CodeView'
import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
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
  kept: { current?: Kept; live?: (text: string) => string }
  used: number
  /** The edits were made on an older version of the file, so they are only saved when the reader says so. */
  behind?: boolean
}
type DiskFile = { path: string; text: string }
/** A new text for one file, worked out from what it holds now. */
export type FileChange = { path: string; relativePath?: string; text: (before: string) => string }
export type Draft = { path: string; relativePath: string; original: string; text: string }
type Options = {
  autosave: boolean
  /** A tidier version of the text, for when saving should also format. */
  tidy?: (doc: OpenDoc) => Promise<string | undefined>
  onSaved: (path: string) => void
}
type Visit = { relativePath: string; line: number }
export type DiskState = 'modified' | 'replaced' | 'missing'
export type Notice = { text: string; disk?: DiskState; failed?: boolean; stays?: boolean; undo?: () => void }

const diskText: Record<DiskState, string> = {
  modified: 'This file changed on disk.',
  replaced: 'Another file has replaced this one on disk.',
  missing: 'This file is no longer on disk.',
}

const behindText = (names: string[]) => names.join(', ') + ' changed on disk after these edits were made. Look them over before you save.'

const tabLimit = 30

export type Answer = 'keep' | 'discard' | 'save'

export const fileName = (path: string) => path.split(/[\\/]/).pop() ?? path
export const unsaved = (doc: OpenDoc) => doc.text !== doc.original

/** The open files. `active` is the one being worked in, and `other` is beside it when the view is split. */
type Open = { docs: OpenDoc[]; active?: number; other?: number; right?: boolean }

export function useDocument(folder: string | undefined, currentLine: () => number, { autosave, tidy, onSaved }: Options) {
  const [tabs, setTabs] = useState<Open>({ docs: [] })
  const [busy, setBusy] = useState(false)
  const [replacing, setReplacing] = useState(0)
  const [notice, setNotice] = useState<Notice>()
  useEffect(() => {
    // Anything that failed, or offers a way back, stays until it is dealt with.
    if (!notice || notice.failed || notice.disk || notice.stays || notice.undo) return
    const timer = setTimeout(() => setNotice(undefined), 6000)
    return () => clearTimeout(timer)
  }, [notice])
  const [asking, setAsking] = useState<{ action: string; names: string[]; save: boolean; answer: (answer: Answer) => void }>()
  const [trail, setTrail] = useState<{ visits: Visit[]; index: number }>({ visits: [], index: -1 })
  const working = useRef(false)
  const ids = useRef(0)
  const uses = useRef(0)
  const showing = useRef<string>(undefined)
  const { docs } = tabs
  const doc = docs.find(item => item.id === tabs.active) ?? null
  const other = docs.find(item => item.id === tabs.other && item !== doc)

  useEffect(() => { showing.current = doc?.path }, [doc?.path])
  // Work that waits for something must look here afterwards, because typing goes on meanwhile.
  const latest = useRef(tabs)
  useLayoutEffect(() => { latest.current = tabs })
  const now = (id: number) => latest.current.docs.find(item => item.id === id)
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
    setTabs(({ docs, active, ...rest }) => {
      const same = docs.findIndex(item => item.path === path)
      const at = same < 0 ? docs.findIndex(item => item.id === active) + 1 : same
      return { ...rest, active: next.id, docs: [...docs.slice(0, at), next, ...docs.slice(same < 0 ? at : at + 1)] }
    })
    setNotice(undefined)
  }

  /** Puts a tab in front. In a split, the two sides keep their places. */
  const bring = (id: number) => setTabs(current => id === current.active ? current : id === current.other
    ? { ...current, active: id, other: current.active, right: !current.right } : { ...current, active: id })

  /** Brings an open tab forward. */
  async function activate(next: OpenDoc, target?: Target) {
    if (next.id !== doc?.id) {
      if (autosave && doc && unsaved(doc) && !doc.behind && !notice?.disk && !notice?.failed && !await write(doc)) return false
      const switched = await hold(() => operate('Couldn’t switch to ' + fileName(next.path) + '.', async () => {
        await invoke('switch_file', { path: next.path })
        bring(next.id)
        setNotice(next.behind ? { text: behindText([fileName(next.path)]), stays: true } : undefined)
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
    const [oldest] = docs.filter(item => item.id !== doc?.id && item !== other && !unsaved(item)).sort((a, b) => a.used - b.used)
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
    if (!await load(relativePath, target)) return false
    setTrail(({ visits, index }) => {
      const kept = visits.slice(0, from ? Math.max(0, index) : index + 1)
      if (from) kept.push(from)
      const next = [...kept, { relativePath, line: target?.line ?? 1 }].slice(-50)
      return { visits: next, index: next.length - 1 }
    })
    return true
  }

  /** Shows a file next to the one being read. Without a path, it is the one used last. */
  async function beside(relativePath?: string) {
    if (!doc) return relativePath && open(relativePath)
    if (relativePath && doc.relativePath === relativePath) return
    const from = doc.id
    if (other) {
      if (!relativePath) return setTabs(current => ({ ...current, other: undefined, right: false }))
      if (!await activate(other)) return
      return open(relativePath)
    }
    const [recent] = docs.filter(item => item !== doc).sort((a, b) => b.used - a.used)
    if (!relativePath && !recent) return setNotice({ text: 'Open a second file to see two side by side.' })
    if (!(relativePath ? await open(relativePath) : await activate(recent))) return
    setTabs(current => current.active === from ? current : { ...current, other: from, right: true })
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
    // With two files side by side, closing one shows a third in its place, or ends the split.
    const spare = docs.filter(item => item !== closing && item !== other)
    const next = front ? spare.find(item => docs.indexOf(item) > at) ?? spare.at(-1) ?? other : undefined
    await hold(() => operate('Couldn’t close ' + fileName(closing.path) + '.', async () => {
      if (next) await invoke('switch_file', { path: next.path })
      await invoke('close_file', { path: closing.path })
      void forgetDrafts([closing.path])
      setTabs(current => {
        const split = current.other !== undefined && current.other !== closing.id && current.other !== next?.id
        return {
          active: front ? next?.id : current.active, docs: current.docs.filter(item => item.id !== closing.id),
          other: split ? current.other : undefined, right: split && current.right,
        }
      })
      if (front) setNotice(undefined)
    }))
    if (!next) return
    showing.current = next.path
    void checkDisk(next.path)
  }

  /** Closes every tab, once the reader has agreed to lose what isn't saved. */
  async function closeAll() {
    await forgetDrafts(docs.map(item => item.path))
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
        ...current,
        active: renamed.get(current.active!) ?? current.active, other: renamed.get(current.other!) ?? current.other,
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
      void forgetDrafts([...gone])
      setTabs(current => {
        const split = current.other !== active && left.some(item => item.id === current.other)
        return { active, docs: current.docs.filter(item => !gone.has(item.path)), other: split ? current.other : undefined, right: split && current.right }
      })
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

  async function store({ id, path, original, text }: OpenDoc) {
    await invoke('save_file', { path, original, text })
    edit(id, () => ({ original: text, behind: undefined }))
    onSaved(path)
  }

  async function write(item: OpenDoc) {
    return operate('Couldn’t save.', async () => {
      await store(item)
      setNotice(undefined)
      return true
    })
  }

  async function save() {
    if (!doc || !unsaved(doc)) return
    let untidy = ''
    const text = await tidy?.(doc).catch(reason => { untidy = String(reason instanceof Error ? reason.message : reason); return undefined })
    let next = now(doc.id)
    if (!next) return
    if (text !== undefined && text !== doc.text) {
      if (next.text === doc.text) next = { ...next, text: await putText(next, text) }
      else untidy = 'The file changed while it was being tidied.'
    }
    const saving = next
    // Another tab may have come forward while the formatter was working.
    const saved = latest.current.active === saving.id ? await write(saving) : await eachTab('Couldn’t save.', () => [saving], store)
    if (saved && untidy) setNotice({ text: 'Saved without formatting. ' + untidy })
    if (latest.current.active === saving.id) void checkDisk(saving.path)
  }

  /** Puts in a text worked out from `item`, unless the file has been edited or closed since. */
  async function settle(item: OpenDoc, text: string) {
    const current = now(item.id)
    if (!current) return
    if (current.text !== item.text) return setNotice({ text: fileName(item.path) + ' changed while Glimpse was working on it, so it was left alone. Try again.' })
    await putText(current, text)
  }

  /** Gives an open file a new text as one step that can be undone, and answers with what it holds then. */
  async function putText(item: OpenDoc, text: string) {
    const { kept } = item
    if (kept.live) {
      const now = kept.live(text)
      // Only the line endings may differ, which the editor doesn't count as an edit.
      edit(item.id, () => ({ text: now }))
      return now
    }
    if (kept.current) {
      const { replaceText } = await import('./code/CodeView')
      kept.current = { ...kept.current, ...replaceText(kept.current.state, text) }
      const now = kept.current.text
      edit(item.id, () => ({ text: now }))
      return now
    }
    edit(item.id, () => ({ text, initialText: text }))
    return text
  }

  /**
   * Changes several files together. Open ones change in their tabs and wait to be saved.
   * The others are written to disk, all or none.
   */
  async function changeFiles(changes: FileChange[], label: string): Promise<boolean> {
    // Typing waits, so an open file can't move on between working out a change and making it.
    const made = await hold(() => operate('Couldn’t make that change.', async () => {
      const opened: Array<{ item: OpenDoc; text: string }> = []
      const written = []
      for (const change of changes) {
        const { relativePath, path, text } = change
        const item = latest.current.docs.find(item => item.path === path || !!item.relativePath && item.relativePath === relativePath)
        if (item) {
          const next = text(item.text)
          if (next !== item.text) opened.push({ item, text: next })
          continue
        }
        if (!relativePath) throw fileName(path) + ' is outside the open folder.'
        const original = (await invoke<{ text: string }>('peek_workspace_file', { id: folder, relativePath })).text
        const next = text(original)
        if (next !== original) written.push({ relativePath, original, text: next })
      }
      if (written.length) await invoke('rewrite_files', { id: folder, changes: written })
      for (const entry of opened) entry.text = await putText(entry.item, entry.text)
      return { opened, done: written }
    }))
    if (!made) return false
    const { opened, done } = made
    const count = done.length + opened.length
    if (!count) return true
    const back: FileChange[] = [
      ...done.map(({ relativePath, original, text }) => ({ path: '', relativePath, text: (now: string) => now === text ? original : now })),
      ...opened.map(({ item, text }) => ({ path: item.path, text: (now: string) => now === text ? item.text : now })),
    ]
    if (count > 1 || done.length) {
      const waiting = opened.length ? (opened.length === count ? ' They are' : opened.length === 1 ? ' One is' : ' ' + opened.length + ' are') + ' open and not saved yet.' : ''
      setNotice({ text: label + ' in ' + count + (count === 1 ? ' file.' : ' files.') + waiting, undo: () => undo.current(back) })
    }
    for (const { relativePath } of done) onSaved(relativePath)
    return true
  }
  const undo = useRef((_: FileChange[]) => {})
  useEffect(() => {
    undo.current = changes => void changeFiles(changes, 'Put back').then(ok => { if (ok) setNotice(undefined) })
  })

  /** Works on tabs one by one, and leaves the one in front where it was. */
  function eachTab(label: string, pick: (docs: OpenDoc[]) => OpenDoc[], action: (item: OpenDoc) => Promise<void>) {
    if (!pick(latest.current.docs).length) return Promise.resolve<true | undefined>(true)
    return hold(() => operate(label, async () => {
      try {
        for (const item of pick(latest.current.docs)) {
          await invoke('switch_file', { path: item.path })
          await action(item)
        }
      } finally {
        const front = latest.current.docs.find(item => item.id === latest.current.active)
        if (front) await invoke('switch_file', { path: front.path })
      }
      return true as const
    }))
  }

  async function saveAll() {
    await eachTab('Couldn’t save every file.', docs => docs.filter(unsaved), store)
  }

  /** Reads files again after something outside the editor may have changed them. Ones with edits are left alone. */
  async function refresh() {
    await eachTab('Couldn’t read the open files again.', docs => docs.filter(item => !unsaved(item)), async item => {
      const { path, original, relativePath } = item
      const state = await invoke<string>('check_active_disk', { path })
      if (state !== 'modified' && state !== 'replaced') return
      const reviewed = await invoke<string>('read_active_disk', { path })
      const { text } = await invoke<DiskFile>('reload_active_file', {
        path, original, reviewed, workspaceId: relativePath ? folder : null, relativePath: relativePath ?? null,
      })
      await putText(item, text)
      edit(item.id, () => ({ original: text }))
    })
    const front = latest.current.docs.find(item => item.id === latest.current.active)
    if (front) void checkDisk(front.path)
  }

  // Unsaved edits are copied aside after a pause, so a crash can't take them.
  const drafted = useRef(new Map<string, string>())
  function forgetDrafts(paths: string[]) {
    const known = paths.filter(path => drafted.current.delete(path))
    return known.length ? invoke<void>('drop_drafts', { paths: known }).catch(() => {}) : Promise.resolve()
  }
  useEffect(() => {
    const timer = setTimeout(() => {
      void forgetDrafts([...drafted.current.keys()].filter(path => !docs.some(item => item.path === path && unsaved(item))))
      for (const item of docs) {
        if (!item.relativePath || !unsaved(item) || drafted.current.get(item.path) === item.text) continue
        drafted.current.set(item.path, item.text)
        void invoke('keep_draft', { path: item.path, original: item.original, text: item.text }).catch(() => drafted.current.delete(item.path))
      }
    }, 1200)
    return () => clearTimeout(timer)
  }, [docs])

  /** Opens files with the edits they had before a crash. */
  async function restore(drafts: Draft[]) {
    const moved: string[] = []
    const edited: string[] = []
    for (const { relativePath, original, text } of drafts) {
      const name = fileName(relativePath)
      const open = latest.current.docs.find(item => item.relativePath === relativePath)
      if (open) {
        // Anything typed since stays one undo away.
        const behind = open.original !== original || undefined
        const done = await hold(() => operate('Couldn’t bring back ' + name + '.', async () => {
          await invoke('switch_file', { path: open.path })
          bring(open.id)
          await putText(open, text)
          edit(open.id, () => ({ behind }))
          return true
        }))
        if (done && unsaved(open) && open.text !== text) edited.push(name)
        if (done && behind) moved.push(name)
        continue
      }
      const file = await operate('Couldn’t open ' + relativePath + '.', () => invoke<DiskFile>('open_workspace_file', { id: folder, relativePath }))
      if (!file) continue
      drafted.current.set(file.path, text)
      const id = ++ids.current
      const behind = file.text !== original || undefined
      const next: OpenDoc = { id, path: file.path, text, original: file.text, initialText: text, relativePath, kept: {}, used: ++uses.current, behind }
      setTabs(current => ({ ...current, active: id, docs: [...current.docs.filter(item => item.path !== file.path), next] }))
      if (behind) moved.push(name)
    }
    const said = [moved.length && behindText(moved), edited.length && edited.join(', ') + ' had newer edits here. Undo brings them back.'].filter(Boolean)
    if (said.length) setNotice({ text: said.join(' '), stays: true })
  }

  // Nothing saves by itself while a question is open or another file is on its way: the answer may be to drop these edits.
  const waiting = !!asking || replacing > 0
  const autosaving = useEffectEvent(() => { if (doc && unsaved(doc) && !doc.behind && !waiting && !notice?.disk && !notice?.failed) void write(doc) })
  useEffect(() => {
    if (!autosave || waiting || !doc || !unsaved(doc)) return
    const timer = setTimeout(() => autosaving(), 900)
    return () => clearTimeout(timer)
  }, [autosave, waiting, doc?.id, doc?.text, doc?.original])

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
  const mayClose = useEffectEvent(async () => {
    if (working.current || !await confirmDiscard('Discard and close')) return false
    await forgetDrafts(docs.map(item => item.path))
    return true
  })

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
    docs, doc, other, right: !!tabs.right && !!other, beside, changeFiles, settle, saveAll, refresh, restore, dirty: !!doc && unsaved(doc), busy, notice, asking, hold, locked: replacing > 0,
    change, create, rename, trash, unsavedIn, open, openFile, select, cycle, close, closeAll, save, saveCopy, reload, confirmDiscard,
    report: (text: string) => setNotice({ failed: true, text }),
    tell: (text: string) => setNotice({ text }),
    dismiss: () => setNotice(undefined),
    back: trail.index > 0 ? () => void step(-1) : undefined,
    forward: trail.index < trail.visits.length - 1 ? () => void step(1) : undefined,
  }
}
