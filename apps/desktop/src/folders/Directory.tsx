import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { ReadingGuide } from './ReadingGuide'

export type Entry = { name: string; relativePath: string; directory: boolean }
type Listing = { entries: Entry[]; truncated: boolean }

type Props = {
  id: string
  relativePath: string
  activate: (entry: Entry) => void
  back: () => void
}

function EntryIcon({ folder }: { folder: boolean }) {
  return <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor"
    strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
    {folder ? <path d="M2 5Q2 3.5 3.5 3.5H8L10 6H16.5Q18 6 18 7.5V15Q18 16.5 16.5 16.5H3.5Q2 16.5 2 15Z" />
      : <path d="M4.5 2.5H11L15.5 7V17.5H4.5ZM11 2.5V7H15.5" />}
  </svg>
}

export function Directory({ id, relativePath, activate, back }: Props) {
  const [listing, setListing] = useState<Listing>()
  const [error, setError] = useState('')
  const [filter, setFilter] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)

  useEffect(() => {
    input.current?.focus()
    invoke<Listing>('list_workspace', { id, relativePath }).then(setListing, reason => {
      setError(`Couldn’t list this folder. ${reason}`)
    })
  }, [id, relativePath])

  const query = filter.toLowerCase()
  const visible = listing?.entries.filter(entry => entry.name.toLowerCase().includes(query)) ?? []

  function move(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return
    if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'Backspace', 'Enter'].includes(event.key)) return
    const rows = Array.from(list.current?.querySelectorAll('button') ?? [])
    const index = rows.indexOf(event.target as HTMLButtonElement)
    const key = event.key
    if (key === 'ArrowDown') rows[Math.min(index + 1, rows.length - 1)]?.focus()
    else if (key === 'ArrowUp') (rows[index - 1] ?? input.current)?.focus()
    else if (index < 0 && key === 'Enter') rows[0]?.click()
    else if (index < 0) return
    else if (key === 'Home') rows[0]?.focus()
    else if (key === 'End') rows.at(-1)?.focus()
    else if (key === 'ArrowRight' && visible[index].directory) rows[index].click()
    else if (key === 'ArrowLeft' || key === 'Backspace') back()
    else return
    event.preventDefault()
  }

  return <div className="directory">
    <input ref={input} onKeyDown={move} aria-describedby="folder-keys" type="search" aria-label="Filter listed entries" placeholder="Filter this folder"
      value={filter} autoComplete="off" spellCheck={false} onChange={event => setFilter(event.target.value)} />
    {error ? <p role="alert">{error}</p> : !listing ? <p role="status">Loading folder…</p> : <>
      {!relativePath && <ReadingGuide id={id} hidden={!!filter} activate={activate} />}
      {listing.truncated && <p className="truncated" role="status">
        Partial listing · Filtering covers only the entries shown.
      </p>}
      <div className="folder-results" style={{ height: Math.min(10, Math.max(3, listing.entries.length)) * 36 }}>
        {!visible.length ? <p role="status">{filter ? 'No matches in this listing.' : 'No visible entries.'}</p>
          : <ul ref={list} onKeyDown={move} aria-label="Folder contents">
            {visible.map(entry => <li key={entry.relativePath}>
              <button className="action" title={entry.name} onClick={() => activate(entry)}
                aria-label={entry.name + (entry.directory ? ', folder' : ', file')}>
                <EntryIcon folder={entry.directory} />
                <bdi>{entry.name}</bdi>
                {entry.directory && <span aria-hidden="true">›</span>}
              </button>
            </li>)}
          </ul>}
      </div>
    </>}
    <footer id="folder-keys"><span>↑ ↓ Navigate</span><span>Enter Open</span><span>Alt ↑ Parent</span></footer>
  </div>
}
