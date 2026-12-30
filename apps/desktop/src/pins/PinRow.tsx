import { EntryName } from '../folders/EntryName'
import { BrowserIcon, EntryIcon } from '../folders/BrowserIcon'
import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import type { WorkspacePins } from './useWorkspacePins'
import './pins.css'

function label(path: string, paths: string[]) {
  const parts = path.split('/')
  for (let count = 1; count < parts.length; count++) {
    const suffix = parts.slice(-count).join('/')
    if (!paths.some(other => other !== path && (other === suffix || other.endsWith('/' + suffix)))) return suffix
  }
  return path
}

function revealPin(item: Element | null) {
  item?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

export function PinRow({ pins, focus }: { pins: WorkspacePins; focus: () => void }) {
  const { paths, active, disabled, select, remove } = pins
  const row = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const list = row.current
    if (!list) return
    const reveal = () => revealPin(list.querySelector(':focus')?.parentElement ??
      list.querySelector('[aria-current]')?.parentElement ?? null)
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(list)
    return () => observer.disconnect()
  }, [active, paths.length])

  function move(event: KeyboardEvent, index: number) {
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
    const last = paths.length - 1
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? last :
      event.key === 'ArrowLeft' ? Math.max(0, index - 1) :
      event.key === 'ArrowRight' ? Math.min(last, index + 1) : undefined
    if (next === undefined) return
    event.preventDefault()
    row.current?.querySelectorAll<HTMLButtonElement>('.pin-file')[next]?.focus()
  }

  if (!paths.length) return null
  return <nav className="pins" aria-label="Pinned files">
    <div className="pin-list" ref={row} onFocus={event => {
      if (event.target.matches(':focus-visible')) revealPin(event.target.closest('.pin-item'))
    }}>
      {paths.map((path, index) => {
        const current = active?.path === path
        return <div className="pin-item" key={path} onKeyDown={event => move(event, index)}>
          <button className="action pin-file" aria-current={current ? 'page' : undefined}
            aria-label={path} title={path} aria-disabled={disabled}
            onClick={event => {
              if (disabled) return
              if (current) return focus()
              event.currentTarget.focus({ preventScroll: true })
              select(path)
            }}>
            <EntryIcon name={path} /><EntryName name={label(path, paths)} />
          </button>
          <button className="action unpin" aria-label={'Unpin ' + path} title={'Unpin ' + path}
            disabled={disabled} onClick={() => {
              const buttons = row.current?.querySelectorAll<HTMLButtonElement>('.pin-file')
              const neighbor = buttons?.[index + 1] ?? buttons?.[index - 1]
              remove(path)
              if (neighbor) neighbor.focus()
              else focus()
            }}><BrowserIcon icon="close" /></button>
        </div>
      })}
    </div>
    <button className="action manage-pins" disabled={disabled} aria-haspopup="dialog"
      onClick={event => {
        event.currentTarget.focus({ preventScroll: true })
        pins.manage?.()
      }} aria-label="Manage pins" title="Manage pins"><BrowserIcon icon="pin" /><span>Manage pins</span></button>
  </nav>
}
