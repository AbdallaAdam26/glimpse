import { invoke, isTauri } from '@tauri-apps/api/core'
import { lazy, Suspense, useCallback, useEffect, useEffectEvent, useRef, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import type { CodeHandle, Focus } from './code/CodeView'
import type { Lines, Thing } from './code/highlight'
import type { BlockContext } from './editor/blockContext'
import type { Found } from './editor/definition'
import type { OutlineItem } from './editor/outline'
import { useAi } from './explain/ai'
import type { Link } from './explain/connections'
import { ExplainPanel } from './explain/ExplainPanel'
import { describe, locate, namesIn } from './explain/places'
import { clamp, defaults, limits, usePreferences } from './preferences'
import { Explorer, type Folder } from './shell/Explorer'
import { Home, type Recent } from './shell/Home'
import { Resizer } from './shell/Resizer'
import { SearchDialog, type SearchMode } from './shell/SearchDialog'
import { Settings } from './shell/Settings'
import { Tabs } from './shell/Tabs'
import { command, mac, shift, shortcutFor } from './shortcuts'
import { Button, Dialog, IconButton } from './ui/controls'
import { Icon } from './ui/icons'
import { fileName, useDocument } from './useDocument'
import './app.css'

const CodeView = lazy(() => import('./code/CodeView'))

const drag = isTauri() && mac ? 'deep' : undefined
const desktopOnly = 'Opening files needs the desktop app. Start it with npm run tauri:dev.'

function App() {
  const [preferences, update] = usePreferences()
  const [folder, setFolder] = useState<Folder>()
  const [search, setSearch] = useState<SearchMode | null>(null)
  const [settings, setSettings] = useState(false)
  const [focus, setFocus] = useState<Focus>({ line: 1 })
  const [block, setBlock] = useState<BlockContext | null>(null)
  const [outline, setOutline] = useState<OutlineItem[] | null>(null)
  const code = useRef<CodeHandle>(null)
  const explain = useRef(() => {})
  const files = useDocument(folder?.id, () => code.current?.line() ?? 1)
  const { doc, docs, dirty, busy, notice, asking } = files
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
        update({ explorer: true })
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
    } else if (folder) setSearch(shortcut)
  })
  useEffect(() => {
    const listen = (event: KeyboardEvent) => keydown(event)
    window.addEventListener('keydown', listen, true)
    return () => window.removeEventListener('keydown', listen, true)
  }, [])

  const actions = {
    create: files.create, rename: files.rename, unsaved: files.unsavedIn,
    async trash(path: string) {
      const problem = await files.trash(path)
      if (problem) files.report('Couldn’t move ' + fileName(path) + ' to the Trash. ' + problem)
      return problem
    },
  }

  const hover = useCallback((lines: Lines | null) => code.current?.show(lines), [])
  const mark = useCallback((things: Thing[]) => code.current?.mark(things), [])
  const peek = (found: Found) => {
    const source = here()
    return source ? describe(found, source) : Promise.resolve(null)
  }
  const names = async (specifier: string) => {
    const source = here()
    return source ? namesIn(specifier, source).catch(() => []) : []
  }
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
          aria-pressed={showExplorer} onClick={() => update({ explorer: !preferences.explorer })} />}
        {folder && <IconButton icon="back" label="Back" shortcut="⌃-" disabled={!files.back} onClick={files.back} />}
        {folder && <IconButton icon="forward" label="Forward" shortcut={'⌃' + shift + '-'} disabled={!files.forward} onClick={files.forward} />}
      </div>
      {folder && <button type="button" className="finder" onClick={() => setSearch('files')}>
        <Icon name="search" size={14} /><span>Search {folder.name}</span><kbd>{command}P</kbd>
      </button>}
      <div className="topbar-side end">
        {(folder || doc) && <IconButton icon="folder" label="Open another folder" shortcut={command + 'O'} disabled={busy} onClick={openFolder} />}
        <IconButton icon="settings" label="Settings" shortcut={command + ','} onClick={() => setSettings(true)} />
        {doc && <IconButton icon="panel" label={showPanel ? 'Hide explanation' : 'Show explanation'} shortcut={mac ? '⌥⌘B' : 'Ctrl+Alt+B'}
          aria-pressed={showPanel} onClick={() => update({ panel: !preferences.panel })} />}
      </div>
    </header>

    <main className="frame">
      {showExplorer && <>
        <Explorer key={folder.id} folder={folder} current={doc?.relativePath} actions={actions} onOpen={path => void files.open(path)} />
        <Resizer label="Explorer width" side="left" value={preferences.explorerWidth} initial={defaults.explorerWidth} range={limits.explorerWidth}
          onChange={value => update({ explorerWidth: clamp('explorerWidth', Math.min(value, innerWidth * .3)) })} />
      </>}
      <div className="center" data-bare={doc || folder ? undefined : ''}>
        {doc && <div className="filebar">
          <Tabs docs={docs} active={doc.id} onSelect={id => void files.select(id)} onClose={id => void files.close(id)} />
          {dirty && <Button disabled={busy} title={'Save (' + command + 'S)'} onClick={() => void files.save()}>Save</Button>}
          <button type="button" className="line-button" title="Go to line (⌃G)" onClick={() => code.current?.goTo()}>Line {focus.line}</button>
          <IconButton icon="search" label="Find in this file" shortcut={command + 'F'} onClick={() => code.current?.find()} />
        </div>}
        {notice && <div className="notice" role={notice.failed ? 'alert' : 'status'}>
          <span>{notice.text}{notice.disk && dirty && ' Your edits are still here.'}</span>
          {(notice.disk === 'modified' || notice.disk === 'replaced') && <Button disabled={busy} onClick={() => void files.reload()}>Reload</Button>}
          {doc && (notice.disk || notice.failed && dirty) && <Button disabled={busy} onClick={() => void files.saveCopy()}>Save a copy</Button>}
          <IconButton icon="close" label="Dismiss" onClick={files.dismiss} />
        </div>}
        {doc ? <Suspense fallback={null}>
          <CodeView key={doc.id} ref={code} path={doc.path} initialText={doc.initialText} kept={doc.kept} wrap={preferences.wrap} locked={files.locked} target={doc.target}
            onChange={text => files.change(doc.id, text)} onFocus={setFocus} onBlock={setBlock} onOutline={setOutline}
            onFollow={found => void jumpTo(found)} onPeek={peek} onNames={names} />
        </Suspense>
          : folder ? <div className="empty">
              <p>Pick a file on the left, or press <kbd>{command}P</kbd> to find one.</p>
            </div>
          : <Home busy={busy} onFolder={openFolder} onFile={() => void openFile()} onRecent={openRecent} />}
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

    {search && folder && <SearchDialog folder={folder.id} mode={search} onMode={setSearch} onClose={() => setSearch(null)}
      onOpen={(path, target) => void files.open(path, target)} />}
    {settings && <Settings preferences={preferences} update={update} status={status} onStatus={refresh} scope={scope}
      onAllow={value => void allow(value)} onClose={() => setSettings(false)} />}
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
