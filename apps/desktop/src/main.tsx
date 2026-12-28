import type { CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import folio from '../../../brand/silver-folio.svg'
import { Reading } from './Reading'
import { useReaderSettings } from './useReaderSettings'
import { useFile } from './useFile'
import { modifier, useFileShortcuts } from './shortcuts'
import { Workspace } from './Workspace'
import './shell.css'

function App() {
  const { file, busy, dirty, open, save, change, error, dismiss, prompt } = useFile()
  useFileShortcuts(open, save)
  const reader = useReaderSettings()
  const style = { '--glimpse-font-size': reader.settings.fontSize + 'px' } as CSSProperties

  const opener = <button className="action" disabled={!!busy} onClick={open}>
    {file ? 'Open…' : busy ? 'Opening…' : 'Open file…'} <kbd>{modifier}O</kbd>
  </button>

  return <div className="shell" style={style}>
    {file ? <Workspace key={file.id} path={file.path} initialText={file.initialText}
      onChange={change} busy={busy} defaultLevel={reader.settings.defaultLevel}
      actions={<>
        <Reading {...reader} />
        <span className="status" role="status">{busy ? busy + '…' : dirty ? 'Unsaved' : 'Saved'}</span>
        {opener}
        <button className="action" disabled={!dirty || !!busy} onClick={save}>Save <kbd>{modifier}S</kbd></button>
      </>}
    /> : <main className="start">
      <img src={folio} width="84" height="84" alt="" />
      <h1>Glimpse</h1>
      {opener}
      <Reading {...reader} />
    </main>}
    {error && <div className="notice" role="alert">
      <span>{error}</span>
      <button className="action" onClick={dismiss}>Dismiss</button>
    </div>}
    {prompt}
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
