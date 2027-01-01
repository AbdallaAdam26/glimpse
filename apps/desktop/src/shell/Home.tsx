import { invoke, isTauri } from '@tauri-apps/api/core'
import { useEffect, useState } from 'react'
import { command } from '../shortcuts'
import { Icon } from '../ui/icons'

export type Recent = { key: string; name: string; location: string }

/** The white mark from brand/nocturne, lit like the glass around it. */
function Nocturne() {
  return <svg className="nocturne" viewBox="2 13 96 78" aria-hidden="true">
    <linearGradient id="nocturne-light" x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
      <stop offset="0" stopColor="currentColor" /><stop offset="1" stopColor="currentColor" stopOpacity=".62" />
    </linearGradient>
    <path fill="url(#nocturne-light)" d="M3 75C20 65 14 14 51 14C67 14 77 25 77 39C77 52 67 62 55 62C46 62 40 57 38.5 50C42 53 46 54.5 50 54.5C58 54.5 64 49 64 41C64 33 58 28 50.5 28C28 28 36 75 3 75ZM5 81C24 81 30 64 48 66C68 68.22 81 69 97 41C93 69 76 83 56 81C33 78.7 28 92 5 81Z" />
  </svg>
}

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
        <Nocturne />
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
