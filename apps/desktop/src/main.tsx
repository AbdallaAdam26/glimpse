import { useState, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import folio from '../../../brand/silver-folio.svg'
import { FolderBrowser, type Location } from './folders/FolderBrowser'
import { Appearance } from './appearance/Appearance'
import { Reading } from './Reading'
import { useReaderSettings } from './useReaderSettings'
import { useFile } from './useFile'
import { modifier, useFileShortcuts } from './shortcuts'
import { Workspace } from './Workspace'
import './shell.css'
import './folders/folders.css'

function App() {
  const { file, busy, dirty, pendingNotes, setNoteStatus, open, openWorkspaceFile, save, change, error, dismiss, prompt } = useFile()
  const [location, setLocation] = useState<Location>()
  const [browsing, setBrowsing] = useState(false)
  function browse() {
    if (!busy && !pendingNotes) setBrowsing(true)
  }
  useFileShortcuts(open, save, browse)
  const [appearance, setAppearance] = useState(false)
  const reader = useReaderSettings()
  const style = { '--glimpse-font-size': reader.settings.fontSize + 'px' } as CSSProperties

  const opener = <button className="action" disabled={!!busy || pendingNotes} onClick={open}>
    {file ? 'Open…' : busy ? 'Opening…' : 'Open file…'} <kbd>{modifier}O</kbd>
  </button>

  const folderShortcut = modifier === '⌘' ? '⇧⌘O' : 'Ctrl+Shift+O'
  const folder = <button className="action folder-toggle" disabled={!!busy || pendingNotes} onClick={browse}
    aria-haspopup="dialog" aria-keyshortcuts="Meta+Shift+O Control+Shift+O" title={`Browse folder (${folderShortcut})`}>
    {file ? 'Folder' : location ? 'Browse folder' : 'Open folder…'}
    {!file && <kbd>{folderShortcut}</kbd>}
  </button>

  return <div className="shell" style={style}>
    {file ? <Workspace key={file.id} path={file.path} initialText={file.initialText}
      text={file.text} onNoteStatus={setNoteStatus}
      workspaceId={file.workspaceId === location?.id ? file.workspaceId : undefined}
      onChange={change} busy={busy} defaultLevel={reader.settings.defaultLevel}
      actions={<>
        {folder}
        <Reading {...reader} appearance={() => setAppearance(true)} />
        <span className="status" role="status">{busy ? busy + '…' : dirty ? 'Unsaved' : 'Saved'}</span>
        {opener}
        <button className="action" disabled={!dirty || !!busy} onClick={save}>Save <kbd>{modifier}S</kbd></button>
      </>}
    /> : <main className="start">
      <img src={folio} width="84" height="84" alt="" />
      <h1>Glimpse</h1>
      {opener}
      {folder}
      <Reading {...reader} appearance={() => setAppearance(true)} />
    </main>}
    {error && <div className="notice" role="alert">
      <span>{error}</span>
      <button className="action" onClick={dismiss}>Dismiss</button>
    </div>}
    {browsing && <FolderBrowser location={location} navigate={setLocation}
      openFile={openWorkspaceFile} close={() => setBrowsing(false)} />}
    <Appearance open={appearance} sample={!file} close={() => setAppearance(false)} />
    {prompt}
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
