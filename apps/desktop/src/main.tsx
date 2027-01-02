import { invoke, isTauri } from '@tauri-apps/api/core'
import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import { Below, type BelowView } from './below/Below'
import { Places, type Group } from './below/Places'
import type { Order } from './below/Screen'
import type { CodeHandle, Focus } from './code/CodeView'
import type { Lines, Thing } from './code/highlight'
import type { Name } from './code/links'
import type { Assist } from './code/positions'
import type { BlockContext } from './editor/blockContext'
import type { Found } from './editor/definition'
import type { OutlineItem } from './editor/outline'
import { useAi } from './explain/ai'
import type { Link } from './explain/connections'
import { ExplainPanel } from './explain/ExplainPanel'
import { describe, locate, namesIn } from './explain/places'
import { clamp, defaults, limits, usePreferences } from './preferences'
import { Card } from './shell/Card'
import { Changes } from './shell/Changes'
import { Explorer, type Folder } from './shell/Explorer'
import { FindEverywhere, noQuery } from './shell/FindEverywhere'
import { Home, type Recent } from './shell/Home'
import { replaceMatches, type FoundFile } from './shell/matches'
import { Menu, type MenuItem } from './shell/Menu'
import { Resizer } from './shell/Resizer'
import { SearchDialog, type Action, type SearchMode } from './shell/SearchDialog'
import { Settings } from './shell/Settings'
import { Tabs } from './shell/Tabs'
import { useTasks } from './shell/useTasks'
import { command, mac, shift, shortcutFor } from './shortcuts'
import type { Seen } from './tools/client'
import { applyEdits, editsByFile, symbolKind, toPath, toUri, type DocumentSymbol, type Location, type TextEdit } from './tools/protocol'
import { problemGroups, useGroups } from './tools/uses'
import { useAuthors, useGit } from './tools/useGit'
import { useTools } from './tools/useTools'
import { Button, Dialog, IconButton } from './ui/controls'
import { Icon } from './ui/icons'
import { fileName, unsaved, useDocument, type Draft, type FileChange, type OpenDoc } from './useDocument'
import './app.css'

const CodeView = lazy(() => import('./code/CodeView'))
const Screen = lazy(() => import('./below/Screen'))

const drag = isTauri() && mac ? 'deep' : undefined
const desktopOnly = 'Opening files needs the desktop app. Start it with npm run tauri:dev.'

type Side = 'files' | 'search' | 'changes'
const ignore = () => {}
/** Files like these are fine without a tool, so nobody is asked to install one. */
const plain = new Set(['JSON', 'YAML', 'TOML', 'HTML', 'CSS', 'Shell', 'Markdown'])
const skippedKey = 'glimpse.skipped-tools'
const skippedTools = (): string[] => { try { return JSON.parse(localStorage.getItem(skippedKey) ?? '[]') as string[] } catch { return [] } }

function App() {
  const [preferences, update] = usePreferences()
  const [folder, setFolder] = useState<Folder>()
  const [search, setSearch] = useState<SearchMode | null>(null)
  const [settings, setSettings] = useState(false)
  const [focus, setFocus] = useState<Focus>({ line: 1 })
  const [block, setBlock] = useState<BlockContext | null>(null)
  const [outline, setOutline] = useState<OutlineItem[] | null>(null)
  const [side, setSide] = useState<Side>('files')
  const [query, setQuery] = useState(noQuery)
  /** Goes up when files may have come or gone, and when one was written. */
  const [turn, setTurn] = useState(0)
  const [writes, setWrites] = useState(0)
  const [below, setBelow] = useState<BelowView>()
  const [order, setOrder] = useState<Order>({ id: 0 })
  const [uses, setUses] = useState<{ name: string; groups: Group[] }>()
  const [running, setRunning] = useState<{ x: number; y: number; items: MenuItem[] }>()
  const [drafts, setDrafts] = useState<Draft[]>([])
  const entered = useRef('')
  const [moved, setMoved] = useState<{ name: string; changes: FileChange[] }>()
  const [waived, setWaived] = useState('')
  const [skipped, setSkipped] = useState(skippedTools)
  const [installing, setInstalling] = useState('')
  const handles = useRef(new Map<number, CodeHandle>())
  const front = useRef<number>(undefined)
  const [code] = useState(() => ({ get current() { return handles.current.get(front.current ?? 0) } }))
  const closeTerminal = useRef(ignore)
  const explain = useRef(() => {})
  const files = useDocument(folder?.id, () => code.current?.line() ?? 1, {
    autosave: preferences.autosave, tidy: preferences.formatOnSave ? doc => tidy(doc) : undefined,
    onSaved(path) {
      setWrites(writes => writes + 1)
      git.refresh()
      tools.languages?.saved(path)
    },
  })
  const { doc, other, docs, dirty, busy, notice, asking } = files
  useLayoutEffect(() => { front.current = doc?.id })
  const tools = useTools(folder?.id, docs, (edits, seen) => changeAll(edits, 'Changed', seen))
  const git = useGit(tools.on ? folder?.id : undefined, [doc?.relativePath, other?.relativePath])
  const authors = useAuthors(tools.on && git.status ? folder?.id : undefined, doc?.relativePath, doc?.text, preferences.authors)
  const changed = useMemo(() => new Map(git.status?.changes.map(({ relativePath, kind }) => [relativePath, kind])), [git.status])
  const placed = docs.find(item => item.relativePath)
  const root = placed && placed.path.slice(0, -placed.relativePath!.length)
  const relative = (path: string) => root && path.startsWith(root) ? path.slice(root.length).replaceAll('\\', '/') : undefined
  const { tasks, find } = useTasks(folder?.id, doc?.relativePath, root)
  const scopeId = doc && !doc.relativePath ? undefined : folder?.id
  const { status, refresh } = useAi(scopeId, doc?.path)

  // Facts about the previous file must never describe the next one.
  const [seen, setSeen] = useState(doc?.id)
  if (seen !== doc?.id) {
    setSeen(doc?.id)
    setFocus({ line: 1 })
    setBlock(null)
    setOutline(null)
  }

  async function enterFolder(pick: () => Promise<Folder | null>) {
    if (!isTauri()) return files.report(desktopOnly)
    if (!await files.confirmDiscard('Discard and open')) return
    try {
      await files.hold(async () => {
        const next = await pick()
        if (!next) return
        await files.closeAll()
        setFolder(next)
        setSide('files')
        setQuery(noQuery)
        setBelow(undefined)
        setOrder({ id: 0 })
        setUses(undefined)
        setMoved(undefined)
        setDrafts([])
        update({ explorer: true })
        entered.current = next.id
        // An answer about a folder that was left again must not land in this one.
        invoke<Draft[]>('waiting_drafts', { id: next.id }).then(found => { if (entered.current === next.id) setDrafts(found) }, ignore)
      })
    } catch (reason) {
      files.report('Couldn’t open that folder. ' + reason)
    }
  }
  const openFolder = () => void enterFolder(() => invoke<Folder | null>('open_workspace'))
  const openRecent = ({ key }: Recent) => void enterFolder(() => invoke<Folder>('open_recent_workspace', { key }))

  async function openFile() {
    if (!isTauri()) return files.report(desktopOnly)
    await files.openFile()
  }

  async function follow({ relativePath, line, column, imported }: Link) {
    if (!relativePath) return line && code.current?.reveal(line)
    let target = line ? { line, column } : undefined
    if (!target && imported && folder) {
      try {
        const [{ text }, { findExportTarget }] = await Promise.all([
          invoke<{ text: string }>('peek_workspace_file', { id: folder.id, relativePath }), import('./editor/exports'),
        ])
        target = findExportTarget(text, relativePath, imported) ?? undefined
      } catch {
        // The file still opens at the top when the definition can't be located.
      }
    }
    await files.open(relativePath, target)
  }

  const here = () => doc && {
    folder: folder?.id, path: doc.path, text: doc.text, relativePath: doc.relativePath,
    opened: (relativePath: string) => docs.find(item => item.relativePath === relativePath)?.text,
  }

  /** Goes to where a name in the code comes from, keeping the way back. */
  async function jumpTo(found: Found) {
    const source = here()
    if (!doc || !source) return
    const place = await locate(found, source).catch(reason => String(reason))
    if (typeof place === 'string') return files.tell(place)
    const { line, column } = place
    const path = place.relativePath ?? doc.relativePath
    if (path) await files.open(path, { line, column })
    else code.current?.reveal(line, column)
  }

  /** Makes changes a language tool worked out, in every file they touch. */
  function changeAll(edits: Map<string, TextEdit[]>, label: string, seen?: Seen) {
    return files.changeFiles([...edits].map(([path, list]) => fitted(path, list, seen?.get(toUri(path)))), label)
  }

  /** Edits point at places in one version of a file, so they are never put into another one. */
  function fitted(path: string, edits: TextEdit[], seen?: string): FileChange {
    return { path, relativePath: relative(path), text(before) {
      if (seen !== undefined && seen !== before) throw fileName(path) + ' changed meanwhile. Try again.'
      return applyEdits(before, edits)
    } }
  }

  async function tidy({ path, relativePath, text }: OpenDoc): Promise<string | undefined> {
    if (!tools.on || !folder || !relativePath) return
    const formatted = await invoke<string | null>('format_text', { id: folder.id, relativePath, text })
    if (formatted !== null) return formatted
    const { client, uri, identifier, state } = tools.files.get(path) ?? {}
    if (state !== 'ready' || !client?.can('documentFormattingProvider')) return
    client.sync(uri!, identifier!, text)
    const indent = /^( +)\S/m.exec(text)?.[1].length
    const edits = await client.request<TextEdit[] | null>('textDocument/formatting', {
      textDocument: { uri }, options: { tabSize: indent && indent <= 8 ? indent : 4, insertSpaces: !/^\t/m.test(text) },
    })
    return applyEdits(text, edits ?? [])
  }

  async function format() {
    if (!doc) return
    if (!tools.on) return needTools('format code')
    try {
      const text = await tidy(doc)
      if (text === undefined) files.tell('There is no formatter for this file yet.')
      else if (text !== doc.text) await files.settle(doc, text)
    } catch (reason) {
      files.report('Couldn’t format. ' + String(reason instanceof Error ? reason.message : reason))
    }
  }

  function needTools(what: string) {
    setWaived('')
    files.tell(folder ? 'Turn on code tools to ' + what + '.' : 'Open the folder to ' + what + '.')
  }

  const go = (path: string, line: number, column?: number) => void files.open(path, { line, column })

  async function showUses(path: string, at: { line: number; character: number }, name: string) {
    const { client, uri } = tools.files.get(path) ?? {}
    if (!client || !folder) return
    try {
      const found = await client.request<Location[] | null>('textDocument/references', { textDocument: { uri }, position: at, context: { includeDeclaration: true } })
      if (!found?.length) return files.tell('Nothing uses “' + name + '”.')
      setUses({ name, groups: await useGroups(folder.id, found, relative, path => docs.find(item => item.path === path)?.text) })
      setBelow('uses')
    } catch (reason) {
      files.tell((reason as Error).message)
    }
  }

  function assistFor(item: OpenDoc): Assist | undefined {
    const known = tools.files.get(item.path)
    if (known?.state !== 'ready' || !known.client) return
    return {
      client: known.client, uri: known.uri, identifier: known.identifier, tell: files.tell,
      async edit(edit, label, seen) {
        const edits = editsByFile(edit)
        if (!edits) { files.tell('That change also moves files, which Glimpse doesn’t do for you.'); return false }
        return changeAll(edits, label, seen)
      },
      uses: (at, name) => void showUses(item.path, at, name),
    }
  }

  /** Goes to where a name comes from: the language tool knows best, and Glimpse's own reading is next. */
  async function followName(item: OpenDoc, name: Name) {
    const assist = assistFor(item)
    if (assist?.client.can('definitionProvider')) {
      type Link = { targetUri: string; targetSelectionRange: Location['range'] }
      const answer = await assist.client.request<Location | Array<Location | Link> | null>('textDocument/definition', {
        textDocument: { uri: assist.uri }, position: name.at,
      }).catch(() => null)
      const [first] = answer ? Array.isArray(answer) ? answer : [answer] : []
      if (first) {
        const { uri, range } = 'targetUri' in first ? { uri: first.targetUri, range: first.targetSelectionRange } : first
        const { line, character } = range.start
        const path = toPath(uri)
        // Already where it is made, so the useful thing is where it goes.
        if (path === item.path && line === name.at.line && character <= name.at.character && range.end.character >= name.at.character) return showUses(item.path, name.at, name.text)
        const target = relative(path)
        if (target) return go(target, line + 1, character + 1)
        return files.tell('“' + name.text + '” comes from ' + fileName(path) + ', outside this folder.')
      }
    }
    if (name.found) await jumpTo(name.found)
    else files.tell('Glimpse couldn’t find where “' + name.text + '” comes from.')
  }

  async function symbols() {
    if (!doc) return []
    const assist = assistFor(doc)
    const found = assist?.client.can('documentSymbolProvider')
      ? await assist.client.request<DocumentSymbol[] | null>('textDocument/documentSymbol', { textDocument: { uri: assist.uri } }).catch(() => null) : null
    if (!found?.length) return outline ?? []
    const list: Array<{ name: string; kind: string; line: number }> = []
    const visit = (items: DocumentSymbol[], within = '') => {
      for (const { name, kind, selectionRange, range, location, children } of items) {
        list.push({ name: within + name, kind: symbolKind(kind), line: (selectionRange ?? range ?? location!.range).start.line + 1 })
        if (children && list.length < 2000) visit(children, name + '.')
      }
    }
    visit(found)
    return list
  }

  async function replaceIn(found: FoundFile[]) {
    const edited = found.find(({ relativePath }) => docs.some(item => item.relativePath === relativePath && unsaved(item)))
    if (edited) {
      files.tell('Save ' + fileName(edited.relativePath) + ' first, so the search reads what you see.')
      return false
    }
    return files.changeFiles(found.map(({ relativePath, matches }) => ({
      path: '', relativePath, text: (before: string) => replaceMatches(before, matches),
    })), 'Replaced')
  }

  function openTerminal(title?: string, command?: string) {
    if (!tools.on) return needTools('use the terminal')
    setOrder(({ id }) => ({ id: id + 1, title, command }))
    setBelow('terminal')
  }

  async function chooseTask(at: { x: number; y: number }) {
    if (!tools.on) return needTools('run things')
    const list = await tasks()
    if (!list.length) return files.tell('Glimpse found nothing to run here. The terminal can run anything.')
    const several = (label: string) => list.filter(task => task.label === label).length > 1
    setRunning({ ...at, items: list.map(({ label, command, about }) => ({
      label: several(label) && about ? label + ' (' + about + ')' : label, hint: several(label) ? undefined : about, run: () => openTerminal(label, command),
    })) })
  }

  /** After something outside the editor may have changed files. */
  async function outside() {
    await files.refresh()
    git.refresh(0)
    setTurn(turn => turn + 1)
    setWrites(writes => writes + 1)
  }

  // Commands in the terminal can change files at any moment, so the lists are read again now and then.
  const terminalOpen = below === 'terminal' && order.id > 0
  useEffect(() => {
    if (!terminalOpen) return
    const timer = setInterval(() => {
      if (!document.hasFocus()) return
      git.refresh(0)
      setTurn(turn => turn + 1)
    }, 5000)
    return () => clearInterval(timer)
  }, [terminalOpen])

  const reviewing = useRef<string>(undefined)
  useEffect(() => {
    if (!reviewing.current || reviewing.current !== doc?.relativePath || !git.originals.get(reviewing.current) || !code.current) return
    reviewing.current = undefined
    code.current.review(true)
  })

  function showSide(next: Side) {
    const hide = preferences.explorer && side === next
    setSide(next)
    update({ explorer: !hide })
  }

  async function allowTools(value: boolean) {
    try {
      await tools.allow(value)
      if (!value) { setOrder({ id: 0 }); setBelow(undefined) }
    } catch (reason) {
      files.report(String(reason))
    }
  }

  async function allow(value: boolean) {
    try {
      await invoke('ai_allow', { id: scopeId ?? null, allow: value })
      await refresh()
    } catch (reason) {
      files.report(String(reason))
    }
  }

  const keydown = useEffectEvent((event: KeyboardEvent) => {
    if (event.isComposing || event.defaultPrevented) return
    const inTerminal = event.target instanceof Element && !!event.target.closest('.terminal')
    // Control belongs to the terminal while typing in it.
    if (inTerminal && event.ctrlKey && !event.metaKey && !event.shiftKey && event.code !== 'Backquote') return
    const shortcut = shortcutFor(event)
    // With no file open, the same keys close the window.
    if (!shortcut || shortcut === 'close' && !doc) return
    event.preventDefault()
    event.stopPropagation()
    if (event.repeat || document.querySelector('dialog[open]')) return
    if (shortcut === 'open-folder') openFolder()
    else if (shortcut === 'save') void files.save()
    else if (shortcut === 'settings') setSettings(true)
    else if (shortcut === 'explorer') update({ explorer: !preferences.explorer })
    else if (shortcut === 'close' && inTerminal) closeTerminal.current()
    else if (shortcut === 'panel') update({ panel: !preferences.panel })
    else if (shortcut === 'close') void files.close()
    else if (shortcut === 'next-tab') files.cycle(1)
    else if (shortcut === 'previous-tab') files.cycle(-1)
    else if (shortcut === 'line') code.current?.goTo()
    else if (shortcut === 'back') files.back?.()
    else if (shortcut === 'forward') files.forward?.()
    else if (shortcut === 'explain') {
      if (!doc) return
      if (preferences.panel) explain.current()
      else update({ panel: true })
    } else if (shortcut === 'commands' || shortcut === 'symbols') setSearch(shortcut)
    else if (shortcut === 'format') void format()
    else if (shortcut === 'split') void files.beside()
    else if (shortcut === 'save-all') void files.saveAll()
    else if (!folder) return
    else if (shortcut === 'terminal') {
      if (below === 'terminal') { setBelow(undefined); code.current?.focus() }
      else if (order.id) setBelow('terminal')
      else openTerminal()
    } else if (shortcut === 'problems') setBelow(below === 'problems' ? undefined : 'problems')
    else if (shortcut === 'text') {
      const chosen = focus.selection?.text
      if (chosen && !chosen.includes('\n')) setQuery(query => ({ ...query, text: chosen }))
      setSide('search')
      update({ explorer: true })
    } else if (shortcut === 'changes') showSide('changes')
    else setSearch('files')
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keydown(event)
    window.addEventListener('keydown', listen, true)
    return () => window.removeEventListener('keydown', listen, true)
  }, [])

  const actions = {
    create: files.create, unsaved: files.unsavedIn,
    async rename(path: string, name: string) {
      const to = [...path.split('/').slice(0, -1), name].join('/')
      const open = new Map(docs.map(({ path, text }) => [path, text]))
      const edits = root && !/[\\/:]/.test(name) ? await tools.languages?.renaming(root + path, root + to) : undefined
      // The card can wait a long while, so it remembers what each file held when the edits were worked out.
      const changes = await Promise.all([...edits ?? []].map(async ([file, list]) => {
        const relativePath = relative(file)
        const held = open.get(file) ?? (relativePath && folder
          ? await invoke<{ text: string }>('peek_workspace_file', { id: folder.id, relativePath }).then(({ text }) => text, () => undefined) : undefined)
        const inside = file === root + path || file.startsWith(root + path + '/')
        return held === undefined ? undefined : fitted(inside ? root + to + file.slice((root + path).length) : file, list, held)
      }))
      const problem = await files.rename(path, name)
      const known = changes.filter(change => change !== undefined)
      if (!problem && known.length) setMoved({ name, changes: known })
      if (!problem) git.refresh()
      return problem
    },
    async trash(path: string) {
      const problem = await files.trash(path)
      if (problem) files.report('Couldn’t move ' + fileName(path) + ' to the Trash. ' + problem)
      return problem
    },
  }

  const hover = useCallback((lines: Lines | null) => code.current?.show(lines), [])
  const mark = useCallback((things: Thing[]) => code.current?.mark(things), [])
  const actionList: Action[] = [
    { label: 'Go to file', hint: command + 'P', run: () => setSearch('files') },
    { label: 'Search all files', hint: command + '⇧F', run: () => { setSide('search'); update({ explorer: true }) } },
    ...doc ? [
      { label: 'Save', hint: command + 'S', run: () => void files.save() },
      { label: 'Save all files', hint: mac ? '⌥⌘S' : 'Ctrl+Alt+S', run: () => void files.saveAll() },
      { label: 'Close file', hint: command + 'W', run: () => void files.close() },
      { label: 'Go to a name in this file', hint: command + '⇧O', run: () => setSearch('symbols') },
      { label: 'Go to line', hint: '⌃G', run: () => code.current?.goTo() },
      { label: 'Find in this file', hint: command + 'F', run: () => code.current?.find() },
      { label: 'Go to definition', hint: 'F12', run: () => code.current?.follow() },
      { label: 'Find every use', hint: '⇧F12', run: () => assistFor(doc) ? code.current?.uses() : files.tell('The language tool for this file isn’t running.') },
      { label: 'Rename this name everywhere', hint: 'F2', run: () => assistFor(doc) ? code.current?.rename() : files.tell('The language tool for this file isn’t running.') },
      { label: 'Fix or change this code', hint: command + '.', run: () => assistFor(doc) ? code.current?.fixes() : files.tell('The language tool for this file isn’t running.') },
      { label: 'Tidy up this file', hint: mac ? '⌥⇧F' : 'Alt+Shift+F', run: () => void format() },
      { label: other ? 'Show one file' : 'Show two files side by side', hint: command + '\\', run: () => void files.beside() },
      ...git.originals.get(doc.relativePath ?? '') ? [{ label: 'Compare with the last commit', run: () => code.current?.review() }] : [],
      { label: preferences.panel ? 'Hide explanation' : 'Show explanation', hint: mac ? '⌥⌘B' : 'Ctrl+Alt+B', run: () => update({ panel: !preferences.panel }) },
    ] : [],
    ...folder ? [
      { label: 'Changes and commits', hint: '⌃⇧G', run: () => { setSide('changes'); update({ explorer: true }) } },
      { label: 'New terminal', hint: '⌃`', run: () => openTerminal() },
      { label: 'Run something', run: () => void chooseTask({ x: innerWidth / 2 - 110, y: 64 }) },
      { label: 'Show problems', hint: command + '⇧M', run: () => setBelow('problems') },
      { label: preferences.authors ? 'Hide who changed a line' : 'Show who changed a line', run: () => update({ authors: !preferences.authors }) },
      ...tools.on ? [{ label: 'Restart language tools', run: () => { tools.languages?.restart() } }] : [{ label: 'Turn on code tools', run: () => void allowTools(true) }],
    ] : [],
    { label: preferences.map ? 'Hide the overview' : 'Show the overview', run: () => update({ map: !preferences.map }) },
    { label: preferences.wrap ? 'Stop wrapping long lines' : 'Wrap long lines', run: () => update({ wrap: !preferences.wrap }) },
    { label: 'Open another folder', hint: command + 'O', run: openFolder },
    { label: 'Settings', hint: command + ',', run: () => setSettings(true) },
  ]
  const peek = (found: Found) => {
    const source = here()
    return source ? describe(found, source) : Promise.resolve(null)
  }
  const names = async (specifier: string) => {
    const source = here()
    return source ? namesIn(specifier, source).catch(() => []) : []
  }
  const groups = problemGroups(tools.problems, relative)
  const problemCount = [...tools.problems.values()].reduce((sum, list) => sum + list.filter(({ severity = 1 }) => severity < 3).length, 0)
  const atHand = doc && tools.files.get(doc.path)
  const asksTrust = !!folder && !!doc?.relativePath && tools.asked && !tools.on && waived !== folder.id
  const missing = atHand?.state === 'missing' && atHand.install && !plain.has(atHand.name) && !skipped.includes(atHand.name) ? atHand : undefined
  const panes = doc ? other ? files.right ? [other, doc] : [doc, other] : [doc] : []
  const jump = useCallback((line: number) => code.current?.reveal(line), [])
  const showExplorer = !!folder && preferences.explorer
  const showPanel = !!doc && preferences.panel
  const from = showPanel ? block?.line : undefined
  const to = block?.endLine
  useEffect(() => code.current?.explain(from && to ? { from, to } : null), [from, to, doc?.id])
  const style = {
    '--code-size': preferences.fontSize + 'px',
    '--explorer': preferences.explorerWidth + 'px',
    '--panel': preferences.panelWidth + 'px',
  } as CSSProperties
  const scope = scopeId ? folder?.name : doc ? fileName(doc.path) : undefined
  const losing = asking?.names.length === 1 ? asking.names[0] : asking?.names.length + ' files'

  return <div className="app" data-glass={drag ? '' : undefined} style={style}>
    <header className="topbar" data-tauri-drag-region={drag}>
      <div className="topbar-side">
        {folder && <IconButton icon="explorer" label={showExplorer ? 'Hide explorer' : 'Show explorer'} shortcut={command + 'B'}
          aria-pressed={showExplorer && side === 'files'} onClick={() => showExplorer && side !== 'files' ? setSide('files') : update({ explorer: !preferences.explorer })} />}
        {folder && <IconButton icon="text" label="Search all files" shortcut={command + '⇧F'} aria-pressed={showExplorer && side === 'search'} onClick={() => showSide('search')} />}
        {folder && <IconButton icon="branch" label="Changes" shortcut="⌃⇧G" aria-pressed={showExplorer && side === 'changes'} onClick={() => showSide('changes')} />}
        {folder && <IconButton icon="back" label="Back" shortcut="⌃-" disabled={!files.back} onClick={files.back} />}
        {folder && <IconButton icon="forward" label="Forward" shortcut={'⌃' + shift + '-'} disabled={!files.forward} onClick={files.forward} />}
      </div>
      {folder && <button type="button" className="finder" onClick={() => setSearch('files')}>
        <Icon name="search" size={14} /><span>Search {folder.name}</span><kbd>{command}P</kbd>
      </button>}
      <div className="topbar-side end">
        {folder && <IconButton icon="terminal" label="Terminal" shortcut="⌃`" aria-pressed={below === 'terminal'}
          onClick={() => below === 'terminal' ? setBelow(undefined) : order.id ? setBelow('terminal') : openTerminal()} />}
        {(folder || doc) && <IconButton icon="folder" label="Open another folder" shortcut={command + 'O'} disabled={busy} onClick={openFolder} />}
        <IconButton icon="settings" label="Settings" shortcut={command + ','} onClick={() => setSettings(true)} />
        {doc && <IconButton icon="panel" label={showPanel ? 'Hide explanation' : 'Show explanation'} shortcut={mac ? '⌥⌘B' : 'Ctrl+Alt+B'}
          aria-pressed={showPanel} onClick={() => update({ panel: !preferences.panel })} />}
      </div>
    </header>

    <main className="frame">
      {showExplorer && <>
        <div className="side" hidden={side !== 'files'}>
          <Explorer key={folder.id} folder={folder} current={doc?.relativePath} actions={actions} changed={changed} turn={turn}
            onOpen={path => void files.open(path)} onBeside={path => void files.beside(path)} />
        </div>
        {side === 'search' && <FindEverywhere key={folder.id} folder={folder.id} query={query} turn={writes} onQuery={setQuery}
          onOpen={(path, target) => void files.open(path, target)} onReplace={replaceIn} />}
        {side === 'changes' && (tools.on ? <Changes key={folder.id} folder={folder.id} status={git.status} problem={git.problem} unsaved={docs.filter(unsaved).length} unsavedIn={files.unsavedIn}
          onOpen={({ relativePath, kind }) => {
            if (kind === 'modified') reviewing.current = relativePath
            void files.open(relativePath).then(() => setFocus(focus => ({ ...focus })))
          }}
          onTrash={actions.trash} onDone={outside} onTell={(text, failed) => failed ? files.report(text) : files.tell(text)} />
          : <section className="side-panel" aria-label="Changes"><div className="side-fields">
            <p>Git is one of this folder’s code tools. Turn them on only for folders you trust.</p>
            <Button disabled={!tools.asked} onClick={() => void allowTools(true)}>Turn on code tools</Button></div></section>)}
        <Resizer label="Explorer width" side="left" value={preferences.explorerWidth} initial={defaults.explorerWidth} range={limits.explorerWidth}
          onChange={value => update({ explorerWidth: clamp('explorerWidth', Math.min(value, innerWidth * .3)) })} />
      </>}
      <div className="center" data-bare={doc || folder ? undefined : ''}>
        {doc && <div className="filebar">
          <Tabs docs={docs} active={doc.id} beside={other?.id} onSelect={id => void files.select(id)} onClose={id => void files.close(id)} />
          {dirty && <Button disabled={busy} title={'Save (' + command + 'S)'} onClick={() => void files.save()}>Save</Button>}
          <button type="button" className="line-button" title="Go to line (⌃G)" onClick={() => code.current?.goTo()}>Line {focus.line}</button>
          {problemCount > 0 && <button type="button" className="line-button problems" title={'Problems (' + command + '⇧M)'} onClick={() => setBelow(below === 'problems' ? undefined : 'problems')}>
            <Icon name="problem" size={13} />{problemCount}</button>}
          {folder && <IconButton icon="run" label="Run" onClick={event => {
            const { left, bottom } = event.currentTarget.getBoundingClientRect()
            void chooseTask({ x: left, y: bottom + 4 })
          }} />}
          {docs.length > 1 && <IconButton icon="split" label={other ? 'Show one file' : 'Show two files side by side'} shortcut={command + '\\'} aria-pressed={!!other} onClick={() => void files.beside()} />}
          <IconButton icon="search" label="Find in this file" shortcut={command + 'F'} onClick={() => code.current?.find()} />
        </div>}
        {doc ? <div className="panes" data-split={other ? '' : undefined}>
          {panes.map(item => {
            const active = item === doc
            return <div key={item.id} className="pane" data-active={active || undefined}>
              {other && <p className="pane-name">{item.relativePath ?? fileName(item.path)}</p>}
              <Suspense fallback={null}>
                <CodeView ref={handle => { if (handle) handles.current.set(item.id, handle); else handles.current.delete(item.id) }}
                  path={item.path} initialText={item.initialText} kept={item.kept} wrap={preferences.wrap} locked={files.locked} target={item.target}
                  onChange={text => files.change(item.id, text)} onFocus={active ? setFocus : ignore} onBlock={active ? setBlock : ignore} onOutline={active ? setOutline : ignore}
                  onFollow={name => void followName(item, name)} onPeek={peek} onNames={names} others={() => docs.filter(other => other !== item).map(({ text }) => text)}
                  assist={assistFor(item)} found={tools.problems.get(item.path)} original={git.originals.get(item.relativePath ?? '')}
                  authors={active ? authors : undefined} map={preferences.map && !other} active={active} onActivate={() => { if (!active) void files.select(item.id) }} />
              </Suspense>
            </div>
          })}
        </div>
          : folder ? <div className="empty">
              <p>Pick a file on the left, or press <kbd>{command}P</kbd> to find one.</p>
            </div>
          : <Home busy={busy} onFolder={openFolder} onFile={() => void openFile()} onRecent={openRecent} />}
        <div className="over">
          {notice && <div className="notice" role={notice.failed ? 'alert' : 'status'}>
            <span>{notice.text}{notice.disk && dirty && ' Your edits are still here.'}</span>
            {(notice.disk === 'modified' || notice.disk === 'replaced') && <Button disabled={busy} onClick={() => void files.reload()}>Reload</Button>}
            {doc && (notice.disk || notice.failed && dirty) && <Button disabled={busy} onClick={() => void files.saveCopy()}>Save a copy</Button>}
            {notice.undo && <Button disabled={busy} onClick={notice.undo}>Undo</Button>}
            <IconButton icon="close" label="Dismiss" onClick={files.dismiss} />
          </div>}
          {folder && (drafts.length > 0 ? <Card title={drafts.length === 1 ? 'Bring back unsaved edits?' : 'Bring back unsaved edits in ' + drafts.length + ' files?'} actions={<>
            <Button onClick={() => { void invoke('drop_drafts', { paths: drafts.map(({ path }) => path) }).catch(ignore); setDrafts([]) }}>Throw away</Button>
            <Button primary onClick={() => { void files.restore(drafts); setDrafts([]) }}>Bring back</Button></>}>
            <p>Glimpse closed before you saved {drafts.slice(0, 3).map(({ relativePath }) => fileName(relativePath)).join(', ')}{drafts.length > 3 && ' and more'}.</p>
          </Card> : moved ? <Card title={'Update what points to ' + moved.name + '?'} actions={<>
            <Button onClick={() => setMoved(undefined)}>Leave them</Button>
            <Button primary onClick={() => { void files.changeFiles(moved.changes, 'Updated'); setMoved(undefined) }}>Update</Button></>}>
            <p>{moved.changes.length === 1 ? 'One file uses' : moved.changes.length + ' files use'} its old name.</p>
          </Card> : asksTrust ? <Card title={'Turn on code tools for ' + folder.name + '?'} actions={<>
            <Button onClick={() => setWaived(folder.id)}>Not now</Button>
            <Button primary onClick={() => void allowTools(true)}>Turn on</Button></>}>
            <p>They check code as you type and run Git, formatters and a terminal. This runs programs from the folder, so only do it if you trust it.</p>
          </Card> : missing ? <Card title={installing === missing.name ? 'Installing the ' + missing.name + ' tool' : 'Add the ' + missing.name + ' tool?'} actions={<>
            <Button onClick={() => {
              const next = [...skipped, missing.name]
              setSkipped(next)
              localStorage.setItem(skippedKey, JSON.stringify(next))
            }}>Not now</Button>
            {installing === missing.name ? <Button primary onClick={() => { setInstalling(''); tools.languages?.retry() }}>It’s done</Button>
              : <Button primary onClick={() => { setInstalling(missing.name); openTerminal('Install', missing.install) }}>Install</Button>}</>}>
            <p>{installing === missing.name ? 'Press the button once the terminal has finished.' : <>It isn’t on this computer. Installing runs <code>{missing.install}</code> in the terminal.</>}</p>
          </Card> : null)}
        </div>
        {folder && (below || order.id > 0) && <div className="below-box" hidden={!below} style={{ height: preferences.belowHeight }}>
          <Resizer label="Height of the panel under the code" side="below" value={preferences.belowHeight} initial={defaults.belowHeight} range={limits.belowHeight}
            onChange={value => update({ belowHeight: clamp('belowHeight', Math.min(value, innerHeight * .7)) })} />
          <Below view={below ?? 'terminal'} problems={problemCount} uses={uses?.name} onAdd={() => openTerminal()} onRun={at => void chooseTask(at)}
            onView={view => view === 'terminal' && !order.id ? openTerminal() : setBelow(view)} onClose={() => { setBelow(undefined); code.current?.focus() }}>
            {below === 'problems' && <Places label="Problems" groups={groups} onOpen={({ label }, { line, column }) => go(label, line, column)}
              empty={tools.on ? 'No problems found in the files that are open.' : 'Turn on code tools to check this folder’s code.'} />}
            {below === 'uses' && <Places label={'Uses of ' + uses?.name} groups={uses?.groups ?? []} empty="Nothing uses it." onOpen={({ label }, { line, column }) => go(label, line, column)} />}
            {order.id > 0 && tools.on && <Suspense fallback={null}>
              <Screen key={folder.id} folder={folder.id} order={order} shown={below === 'terminal'} onFind={find}
                onOpen={({ path, line = 1, column }) => go(path, line, column)} onEnded={() => void outside()}
                onEmpty={() => { setOrder({ id: 0 }); setBelow(undefined); code.current?.focus() }} onCloser={close => { closeTerminal.current = close }} />
            </Suspense>}
          </Below>
        </div>}
      </div>
      {showPanel && <>
        <Resizer label="Explanation width" side="right" value={preferences.panelWidth} initial={defaults.panelWidth} range={limits.panelWidth}
          onChange={value => update({ panelWidth: clamp('panelWidth', Math.min(value, innerWidth * .45)) })} />
        <ExplainPanel doc={doc} folder={scopeId} focus={focus} block={block} outline={outline} depth={preferences.depth}
          auto={preferences.autoExplain} status={status} explain={explain} onDepth={depth => update({ depth })}
          onJump={jump} onHover={hover} onMarks={mark} onFollow={link => void follow(link)} onConnect={() => setSettings(true)}
          onAllow={() => void allow(true)} />
      </>}
    </main>

    {running && <Menu label="Run" at={running} items={running.items} onClose={() => setRunning(undefined)} />}
    {search && <SearchDialog folder={folder?.id} mode={search} actions={actionList} symbols={doc ? symbols : undefined} onJump={line => code.current?.reveal(line)} onMode={setSearch} onClose={() => setSearch(null)}
      onOpen={(path, target) => void files.open(path, target)} />}
    {settings && <Settings preferences={preferences} update={update} status={status} onStatus={refresh} scope={scope}
      onAllow={value => void allow(value)} tools={folder && { folder: folder.name, on: tools.on, allow: value => void allowTools(value) }} onClose={() => setSettings(false)} />}
    {asking && <Dialog label="Unsaved changes" className="confirm" onClose={() => asking.answer('keep')}>
      <h2>Discard your changes to {losing}?</h2>
      <p>You haven’t saved them, and this can’t be undone.</p>
      <div><Button autoFocus onClick={() => asking.answer('keep')}>Keep editing</Button>
        <Button primary={!asking.save} onClick={() => asking.answer('discard')}>{asking.action}</Button>
        {asking.save && <Button primary onClick={() => asking.answer('save')}>Save and close</Button>}</div>
    </Dialog>}
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
