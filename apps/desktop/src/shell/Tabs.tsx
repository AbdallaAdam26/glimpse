import { useEffect, useRef, type KeyboardEvent } from 'react'
import { command } from '../shortcuts'
import { FileMark, Icon } from '../ui/icons'
import { fileName, unsaved, type OpenDoc } from '../useDocument'

/** Files with the same name also say which folder they are in. */
function folderOf(doc: OpenDoc, docs: OpenDoc[]) {
  const name = fileName(doc.path)
  if (!docs.some(other => other !== doc && fileName(other.path) === name)) return
  return doc.path.split(/[\\/]/).at(-2)
}

export function Tabs({ docs, active, beside, onSelect, onClose }: {
  docs: OpenDoc[]; active: number | undefined; beside?: number; onSelect: (id: number) => void; onClose: (id: number) => void
}) {
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const node = strip.current!
    // Also when the strip gets narrower, so the open file's tab is always in sight.
    const watch = new ResizeObserver(() => node.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
    watch.observe(node)
    return () => watch.disconnect()
  }, [active, docs.length])

  function keydown(event: KeyboardEvent, id: number) {
    const tab = event.currentTarget
    if (event.key === 'Enter' || event.key === ' ') onSelect(id)
    else if (event.key === 'Delete' || event.key === 'Backspace') onClose(id)
    else if (event.key === 'ArrowLeft') (tab.previousElementSibling as HTMLElement | null)?.focus()
    else if (event.key === 'ArrowRight') (tab.nextElementSibling as HTMLElement | null)?.focus()
    else return
    event.preventDefault()
  }

  return <div className="tabs" role="tablist" aria-label="Open files" ref={strip}
    onWheel={event => { if (!event.deltaX) event.currentTarget.scrollLeft += event.deltaY }}>
    {docs.map(doc => {
      const name = fileName(doc.path)
      const folder = folderOf(doc, docs)
      const edited = unsaved(doc)
      return <div key={doc.id} className="tab" role="tab" aria-selected={doc.id === active} tabIndex={doc.id === active ? 0 : -1}
        aria-label={name + (folder ? ' in ' + folder : '') + (edited ? ', unsaved' : '')} title={doc.relativePath ?? doc.path}
        data-beside={doc.id === beside || undefined} data-unsaved={edited ? '' : undefined} onClick={() => onSelect(doc.id)} onKeyDown={event => keydown(event, doc.id)}
        onAuxClick={event => { if (event.button === 1) onClose(doc.id) }}>
        <FileMark name={doc.path} />
        <span className="tab-name">{name}{folder && <small>{folder}</small>}</span>
        <button type="button" className="tab-close" tabIndex={-1} aria-label={'Close ' + name}
          title={doc.id === active ? 'Close (' + command + 'W)' : 'Close'}
          onClick={event => { event.stopPropagation(); onClose(doc.id) }}><Icon name="close" size={13} /></button>
      </div>
    })}
  </div>
}
