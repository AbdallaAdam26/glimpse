import { invoke, isTauri } from '@tauri-apps/api/core'
import { useEffect, useState } from 'react'
import folio from '../../../../brand/silver-folio.svg'
import { command } from '../shortcuts'
import { Icon } from '../ui/icons'

export type Recent = { key: string; name: string; location: string }

export function Home({ busy, onFolder, onFile, onRecent }: {
  busy: boolean; onFolder: () => void; onFile: () => void; onRecent: (recent: Recent) => void
}) {
  const [recents, setRecents] = useState<Recent[]>([])
  useEffect(() => {
    if (isTauri()) invoke<Recent[]>('recent_workspaces').then(setRecents, () => {})
  }, [])
  return <div className="home">
    <div className="home-body">
      <header>
        <img src={folio} alt="" width={44} height={44} />
        <div><h1>Glimpse</h1><p>Open some code and see what it does.</p></div>
      </header>
      <div className="home-actions">
        <button type="button" disabled={busy} onClick={onFolder}>
          <Icon name="folder" size={18} /><span>Open a folder</span><kbd>{command}O</kbd>
        </button>
        <button type="button" disabled={busy} onClick={onFile}>
          <Icon name="file" size={18} /><span>Open a single file</span>
        </button>
      </div>
      {recents.length > 0 && <section aria-labelledby="recent">
        <h2 id="recent">Recent</h2>
        <ul>{recents.map(recent => <li key={recent.key}>
          <button type="button" disabled={busy} onClick={() => onRecent(recent)}>
            <span>{recent.name}</span><small>{recent.location}</small>
          </button>
        </li>)}</ul>
      </section>}
    </div>
  </div>
}
