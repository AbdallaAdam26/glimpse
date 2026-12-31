import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ranked, type Choice } from './rank'
import { DocumentIcon, FileIcon } from './FileIcon'
import './picker.css'

type Props = {
  title: string
  placeholder: string
  hint?: string
  filter?: ReactNode
  compact?: boolean
  stacked?: boolean
  revealDetail?: boolean
  renderFolder?: (folder: string, path: string) => ReactNode
  onNavigate?: () => void
  choices: Choice[]
  rank?: typeof ranked
  empty?: string
  busy?: string
  closeOnSelect?: boolean
  locked?: boolean
  recovery?: ReactNode
  error?: string
  truncated?: boolean
  close: () => void
}

export function Picker({ title, placeholder, hint, filter, compact, stacked, revealDetail, renderFolder, onNavigate, choices, rank = ranked, empty, busy, closeOnSelect, locked, error, recovery, truncated, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const [limit, setLimit] = useState(60)
  const results = useMemo(() => rank(choices, query), [choices, query, rank])
  const active = Math.min(index, results.length - 1)
  const selected = results[active]
  const shown = results.slice(0, Math.max(limit, active + 1))

  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])

  useLayoutEffect(() => {
    if (!locked) input.current?.focus()
  }, [locked])

  useLayoutEffect(() => {
    const reveal = () => list.current?.children[active]?.scrollIntoView({ block: 'nearest' })
    reveal()
    window.addEventListener('resize', reveal)
    return () => window.removeEventListener('resize', reveal)
  }, [active, query, error])

  function dismiss() {
    if (locked) return
    dialog.current?.close()
    close()
  }

  function choose(choice: Choice, shiftEnter = false) {
    if (locked) return
    if (closeOnSelect) dismiss()
    if (shiftEnter && choice.onShiftEnter) choice.onShiftEnter()
    else choice.run()
  }

  function resetSelection() {
    onNavigate?.()
    setIndex(0)
    setLimit(60)
    if (list.current) list.current.scrollTop = 0
  }

  function move(event: KeyboardEvent<HTMLElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
    if (event.key === 'Escape') {
      event.preventDefault()
      dismiss()
      return
    }
    if (!selected || locked) return
    const last = results.length - 1
    switch (event.key) {
      case 'ArrowDown': setIndex(active === last ? 0 : active + 1); break
      case 'ArrowUp': setIndex(active === 0 ? last : active - 1); break
      case 'Home': setIndex(0); break
      case 'End': setIndex(last); break
      case 'Enter': if (!event.repeat) choose(selected, event.shiftKey); break
      default: return
    }
    if (event.key !== 'Enter') onNavigate?.()
    event.preventDefault()
  }

  return <dialog className="picker" ref={dialog} aria-labelledby="picker-title"
    onCancel={event => { event.preventDefault(); dismiss() }}>
    <div className="picker-heading">
      <h2 id="picker-title">{title}</h2>
      <button type="button" disabled={locked} onClick={dismiss} aria-label="Close picker" title="Close (Esc)"><FileIcon name="close" /></button>
    </div>
    {!recovery && <div className="picker-search">
      <FileIcon name="search" />
      <input ref={input} autoFocus role="combobox" autoComplete="off" spellCheck={false}
        aria-describedby={hint ? 'picker-hint' : undefined} aria-label={placeholder} aria-controls="picker-list" aria-expanded="true" aria-autocomplete="list"
        aria-activedescendant={selected ? 'choice-' + active : undefined}
        placeholder={placeholder} readOnly={locked} value={query} onKeyDown={move}
        onChange={event => {
          setQuery(event.target.value)
          resetSelection()
        }} />
    </div>}
    {filter && <div onChange={resetSelection} onKeyDown={event => {
      if (event.key === 'Enter') move(event)
    }}>{filter}</div>}
    {hint && <p id="picker-hint">{hint}</p>}
    {truncated && <p className="partial" role="status">Partial results · Some workspace files were omitted.</p>}
    {error && <p role="alert">{error}</p>}
    {recovery}
    <ul id="picker-list" data-stacked={stacked} data-reveal-detail={revealDetail} ref={list} role="listbox" aria-label={title} aria-busy={!!busy}
      onScroll={({ currentTarget: node }) => {
        if (node.scrollTop + node.clientHeight >= node.scrollHeight - 100 && shown.length < results.length) {
          setLimit(shown.length + 60)
        }
      }}>
      {shown.map((choice, i) =>
        <li role="option" id={'choice-' + i} key={choice.id ?? choice.path ?? choice.title}
          aria-selected={active === i} aria-disabled={locked} aria-label={choice.path} title={choice.path ?? (choice.location && choice.detail)}
          aria-posinset={i + 1} aria-setsize={results.length}
          onMouseDown={event => event.preventDefault()} onClick={() => {
            if (locked) return
            setIndex(i)
            choose(choice)
          }}>
          {choice.icon}
          {choice.path && <DocumentIcon name={choice.title} />}
          {choice.point === undefined ? <bdi>{choice.title}</bdi> :
            <bdi className="source-point" dir="ltr" title={choice.title}>
              <span dir="rtl"><bdi dir="ltr">{choice.title.slice(0, choice.point)}</bdi></span>
              <i aria-hidden="true" />
              <span>{choice.title.slice(choice.point)}</span>
            </bdi>}
          {choice.detail && (renderFolder && choice.path ? renderFolder(choice.detail, choice.path) :
            <small dir={choice.path ? 'rtl' : 'ltr'}><bdi>{choice.detail}</bdi></small>)}
          {choice.location && <span className="symbol-location">{choice.location}</span>}
          {choice.shortcut && <kbd>{choice.shortcut}</kbd>}
        </li>)}
    </ul>
    {(busy || (selected ? !compact : !error)) && <div className="picker-footer">
      <span role="status">{busy || (selected ? results.length + (results.length === 1 ? ' result' : ' results')
        : query ? 'No matches' : empty ?? 'No files found')}</span>
      {selected && !locked && <><span>↑ ↓ Navigate</span><span>Enter Select</span></>}
    </div>}
  </dialog>
}
