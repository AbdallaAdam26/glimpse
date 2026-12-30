import { EntryName } from '../folders/EntryName'
import { Fragment, useId, useRef, useState } from 'react'
import { FileTypeIcon, FileIcon } from './FileIcon'
import './filePath.css'

function focusPath(node: HTMLDivElement | null) {
  node?.focus({ preventScroll: true })
}

export function FilePath({ path, name }: { path: string, name: string }) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  const parts = open ? path.split(/(?<=[\\/])/) : []
  return <>
    <button ref={trigger} className="path-trigger" aria-label={'Full path for ' + name}
      aria-expanded={open} aria-controls={open ? id : undefined}
      onMouseDown={event => { if (open) event.preventDefault() }}
      onClick={event => {
        if (open) event.currentTarget.focus()
        else setOpen(true)
      }}>
      <FileTypeIcon name={name} /><FileIcon name="down" /><strong><EntryName name={name} /></strong>
    </button>
    {open && <div className="path-detail" id={id} role="region" aria-label="Full file path"
      tabIndex={0} ref={focusPath}
      onBlur={() => setOpen(false)}
      onKeyDown={event => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        trigger.current?.focus()
      }}>
      <bdi>{parts.map((part, index) =>
        <Fragment key={index}>{index > 0 && <wbr />}{index === parts.length - 1 ? <b>{part}</b> : part}</Fragment>)}</bdi>
    </div>}
  </>
}
