import { useRef, type KeyboardEvent } from 'react'
import { FileMark } from '../ui/icons'
import { fileName } from '../useDocument'

export type Spot = { line: number; column: number; text: string; level?: 'error' | 'warning' | 'info' | 'hint'; about?: string }
export type Group = { path: string; label: string; outside?: boolean; spots: Spot[] }

/** Places in code, gathered by file. */
export function Places({ label, groups, empty, onOpen }: { label: string; groups: Group[]; empty: string; onOpen: (group: Group, spot: Spot) => void }) {
  const list = useRef<HTMLDivElement>(null)
  function keydown(event: KeyboardEvent) {
    const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
    if (!by) return
    event.preventDefault()
    const rows = [...list.current!.querySelectorAll('button')]
    rows[rows.indexOf(document.activeElement as HTMLButtonElement) + by]?.focus()
  }
  if (!groups.length) return <p className="below-note">{empty}</p>
  return <div className="places" role="group" aria-label={label} ref={list} onKeyDown={keydown}>
    {groups.map(group => <section key={group.path}>
      <h3 title={group.label}><FileMark name={group.path} />{fileName(group.label)}<small>{group.label.slice(0, Math.max(0, group.label.lastIndexOf('/')))}</small></h3>
      {group.spots.map((spot, index) => <button key={index} type="button" disabled={group.outside} onClick={() => onOpen(group, spot)}
        title={group.outside ? 'This file is outside the open folder' : undefined}>
        {spot.level && <i data-level={spot.level} aria-label={spot.level} role="img" />}
        <span>{spot.text}</span>{spot.about && <small>{spot.about}</small>}<small>{spot.line}</small>
      </button>)}
    </section>)}
  </div>
}
