import { lazy, Suspense, useRef, useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import folio from '../../../brand/silver-folio.svg'
import { FileState } from './navigation/FileStatus'
import { FileIcon } from './navigation/FileIcon'
import { Navigation } from './navigation/Navigation'
import type { WorkspaceActions } from './navigation/commands'
import type { Location } from './folders/pickFolder'
import { FolderBrowser } from './folders/FolderBrowser'
import { Appearance } from './appearance/Appearance'
import { CompareDialog } from './recovery/CompareDialog'
import { DiskReview } from './recovery/useDiskStatus'
import { focusDocument } from './recovery/focusDocument'
import { RecoveryNotice } from './recovery/RecoveryNotice'
import { Reading } from './Reading'
import { ReaderPreferences, useReaderSettings } from './useReaderSettings'
import { useSourceMode } from './useSourceMode'
import { PinManager } from './pins/PinManager'
import { PinRow } from './pins/PinRow'
import { useWorkspacePins } from './pins/useWorkspacePins'
import { useWorkspaceLevel } from './useWorkspaceLevel'
import { useFile } from './useFile'
import { modifier } from './shortcuts'
import { macWindow } from './macWindow'
import './shell.css'
import './macWindow.css'
import './welcome.css'
import './frame.css'
import './folders/folders.css'

const Sample = lazy(() => import('./Sample'))
const Workspace = lazy(() => import('./Workspace'))

function App() {
  const [start, setStart] = useState<'home' | 'sample' | 'returned'>('home')
  const source = useSourceMode()
  const [location, setLocation] = useState<Location>()
  const workspaceLevel = useWorkspaceLevel(location?.id)
  const { sampleGuard, file, visit, steps, recovery, reload, reloadBlocked, disk, busy, dirty, pendingNotes, setNoteStatus, open, create, openWorkspaceFile, openMatch, openCaller, openPeek, save, change, error, dismiss, prompt } = useFile(source.readOnly, workspaceLevel)
  const workspaceFile = location && file?.workspaceId === location.id && file.relativePath
    ? { id: location.id, relativePath: file.relativePath, openCaller, openPeek } : undefined
  const pins = useWorkspacePins(location?.id, visit, openWorkspaceFile, !!busy || pendingNotes)
  const [sidebar, setSidebar] = useState<string>()
  const project = workspaceFile && location ? {
    id: location.id, name: location.trail[0].name, current: workspaceFile.relativePath,
    visible: sidebar === location.id, toggle: () => setSidebar(id => id === location.id ? undefined : location.id),
    open: openWorkspaceFile,
  } : undefined
  const [browsing, setBrowsing] = useState(false)
  function browse() {
    if (!busy && !pendingNotes) setBrowsing(true)
  }
  const trigger = useRef<HTMLButtonElement>(null)
  const [appearance, setAppearance] = useState(false)
  const reader = useReaderSettings()
  const style = { '--glimpse-font-size': reader.settings.fontSize + 'px' } as CSSProperties

  const openButton = useRef<HTMLButtonElement>(null)
  const opener = <button ref={openButton} className="action open-file" disabled={!!busy || pendingNotes} onClick={open}>
    {!file && <FileIcon name="file" />}
    {file ? 'Open…' : busy ? busy + '…' : 'Open file…'} <kbd>{modifier}O</kbd>
  </button>

  const folderShortcut = modifier === '⌘' ? '⇧⌘O' : 'Ctrl+Shift+O'
  const folder = <button className={file ? 'action folder-toggle file-tool' : 'action folder-toggle'}
    data-project={project?.name}
    aria-label={file ? 'Folder' : undefined} data-hint={file ? 'Folder · ' + folderShortcut : undefined} disabled={!!busy || pendingNotes} onClick={browse}
    aria-haspopup="dialog" aria-keyshortcuts="Meta+Shift+O Control+Shift+O" title={file ? undefined : `Browse folder (${folderShortcut})`}>
    <FileIcon name="folder" />
    {!file && (location ? 'Browse folder' : 'Open folder…')}
    <kbd>{folderShortcut}</kbd>
  </button>

  function saveFromButton(button: HTMLButtonElement) {
    if (document.activeElement === button) {
      button.addEventListener('blur', event => {
        if (!button.disabled || event.relatedTarget || document.activeElement !== document.body) return
        if (!document.hasFocus() || document.querySelector('dialog[open]')) return
        document.querySelector<HTMLElement>('#primary-source .cm-content')?.focus({ preventScroll: true })
      }, { once: true })
    }
    void save()
  }

  function actions(workspace?: WorkspaceActions) {
    const appearance = () => setAppearance(true)
    const navigation = <Navigation steps={steps} pinnedPaths={pins.paths} managePins={pins.manage} pin={pins.command} source={source} workspace={workspace} check={disk.check} compare={recovery.compare} copy={recovery.copy} disabled={!!busy || pendingNotes}
      location={location} navigate={setLocation} openFile={openWorkspaceFile} openMatch={openMatch}
      open={open} create={create} save={save} dirty={dirty} browse={browse}
      focus={reader.focus} reading={() => trigger.current?.click()} appearance={appearance} />
    const settings = <Reading inFile={!!workspace} {...reader} workspace={workspaceLevel} workspaceName={location?.trail[0].name} trigger={trigger} appearance={appearance} />
    const pending = source.mode === 'changing' || source.mode === 'checking'
    const lock = pending ? <button className="action session-lock" disabled>
      {source.mode === 'changing' ? 'Updating…' : 'Checking…'}
    </button> : source.readOnly && <button className="action session-lock" disabled={!!busy}
      title="Enable editing for this session" aria-label="Read-only · Enable editing" onClick={() => source.choose(false)}>
      {!file && <FileIcon name="lock" />}Read-only
    </button>
    if (!workspace) return <>{opener}{folder}{navigation}{settings}{lock}</>
    return <>
      {settings}
      {navigation}
      {!workspace.distractionFree && opener}
      {lock || (!workspace.distractionFree &&
        <button className="action save-file" disabled={!dirty || !!busy}
          onMouseDown={event => { if (document.activeElement?.matches('#primary-source .cm-content')) event.preventDefault() }}
          onClick={event => saveFromButton(event.currentTarget)}
          aria-keyshortcuts="Meta+S Control+S" data-hint={'Save changes · ' + modifier + 'S'}>Save <kbd>{modifier}S</kbd></button>)}
    </>
  }

  return <div className="shell" data-mac-window={macWindow || undefined} style={style} inert={busy === 'Creating'}
    onClickCapture={event => {
      const reading = trigger.current
      if (event.detail && event.target instanceof Node && reading?.contains(event.target)) {
        reading.focus({ preventScroll: true })
      }
    }}>
    {macWindow && <div className="title-drag" aria-hidden="true" data-tauri-drag-region="" />}
    {!file && start !== 'sample' && <PinRow pins={pins} focus={() => trigger.current?.focus()} />}
    {file ? <Suspense fallback={<span className="reader-loading" role="status">Loading editor…</span>}>
      <ReaderPreferences value={reader}>
        <FileState value={{ dirty, busy, readOnly: source.readOnly }}>
          <DiskReview value={disk.review}>
            <Workspace readOnly={source.readOnly} key={file.id} path={file.path} initialText={file.initialText} startEditing={file.startEditing}
              text={file.text} original={file.original} searchHit={file.searchHit} peekPosition={file.peekPosition} onNoteStatus={setNoteStatus}
              project={project} workspaceFile={workspaceFile} workspaceLevel={workspaceFile ? workspaceLevel?.level : undefined} pins={pins} visit={visit}
              onChange={change} busy={busy} folder={folder} actions={actions}
            />
          </DiskReview>
        </FileState>
      </ReaderPreferences>
    </Suspense> : start === 'sample' ? <Suspense fallback={<span className="reader-loading" role="status">Loading sample…</span>}>
      <Sample {...sampleGuard} reader={reader} close={() => setStart('returned')} />
    </Suspense> : <main className="start">
      <img src={folio} width="84" height="84" alt="" />
      <h1>Glimpse</h1>
      {actions()}
      <button className="action explore-sample" autoFocus={start === 'returned'} disabled={!!busy}
        onClick={() => {
          dismiss()
          setStart('sample')
        }}><FileIcon name="book" />Explore sample</button>
    </main>}
    {pins.error && <div className="notice" role="alert">
      <span>{pins.error}</span>
      <button className="action" onClick={pins.dismiss}>Dismiss</button>
    </div>}
    {source.error && <div className="notice" role="alert">
      <span>{source.error}</span>
      <button className="action" onClick={source.dismiss}>Dismiss</button>
    </div>}
    {error && <div className="notice" role="alert">
      <span>{error}</span>
      <button className="action" autoFocus={!file && start !== 'sample'} onClick={() => {
        dismiss()
        if (file) focusDocument()
        else openButton.current?.focus()
      }}>Dismiss</button>
    </div>}
    {file && <RecoveryNotice disk={disk} recovery={recovery} busy={!!busy} />}
    {file && recovery.comparing && <CompareDialog key={'compare-' + file.id} path={file.path} buffer={file.text} recovery={recovery}
      dirty={dirty} reload={reload} blocked={reloadBlocked} reloading={busy === 'Reloading'} />}
    {browsing && <FolderBrowser managePins={pins.manage} location={location} navigate={setLocation}
      openFile={openWorkspaceFile} close={() => setBrowsing(false)} />}
    {pins.manager && location && <PinManager key={location.id} {...pins.manager} name={location.trail[0].name} />}
    <Appearance open={appearance} sample={!file} close={() => setAppearance(false)} />
    {prompt}
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
