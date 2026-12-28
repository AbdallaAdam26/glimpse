import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { redo, undo } from '@codemirror/commands'
import { foldAll, unfoldAll } from '@codemirror/language'
import { openSearchPanel } from '@codemirror/search'
import type { EditorView } from '@codemirror/view'
import { outlineUpdates } from './outlineUpdates'
import type { OutlineItem } from './outline'
import type { Level } from './reading'

const levels = [1, 2, 3, 4] as const
const names = ['Symbol outline', 'Summary', 'Preview', 'Source']
type Choose = (level: Level) => void

function readingKey(event: KeyboardEvent, choose: Choose, exit: () => void) {
  if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey || event.nativeEvent.isComposing) return
  if (event.key === 'Escape' || event.key === 'F6') {
    event.preventDefault()
    exit()
    return
  }
  const next = levels.find(number => event.key === String(number))
  if (next) {
    event.preventDefault()
    choose(next)
  }
}

type Tools = {
  controls: RefObject<HTMLDivElement | null>
  level: Level | null
  choose: Choose
  run: (command: (view: EditorView) => void) => void
}

export function Toolbar({ controls, level, choose, run }: Tools) {
  return (
    <div className="glimpse-tools" role="group" aria-label="Editor actions">
      {level && <>
        <div className="glimpse-levels" role="group" aria-label="Reading level" ref={controls}
          onKeyDown={event => readingKey(event, choose, () => run(view => view.focus()))}>
          {levels.map(number => (
            <button key={number} type="button" data-level={number} aria-pressed={level === number}
              aria-label={names[number - 1]} aria-keyshortcuts={String(number)}
              title={`${number} · ${names[number - 1]} (F6 to navigate, Esc to edit)`}
              onClick={() => choose(number)}>
              {number}<span>{number === 1 ? 'Outline' : names[number - 1]}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => run(view => { unfoldAll(view); foldAll(view) })}>Fold all</button>
      </>}
      <button type="button" onClick={() => run(openSearchPanel)}>Find</button>
      <button type="button" onClick={() => run(undo)}>Undo</button>
      <button type="button" onClick={() => run(redo)}>Redo</button>
    </div>
  )
}

type ListProps = {
  editor: RefObject<EditorView | null>
  open: (line: number) => void
  choose: Choose
  exit: () => void
}

export function SymbolList({ editor, open, choose, exit }: ListProps) {
  const [items, setItems] = useState<OutlineItem[] | null>(null)
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const updates = outlineUpdates(setItems)
    updates.refresh(editor.current!.state)
    return updates.cancel
  }, [editor])
  useLayoutEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest' })
  }, [items])
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement
    const next = event.key === 'ArrowDown' ? target.nextElementSibling :
      event.key === 'ArrowUp' ? target.previousElementSibling : null
    if (next instanceof HTMLButtonElement) {
      event.preventDefault()
      next.focus()
    } else readingKey(event, choose, exit)
  }
  const state = editor.current?.state
  const line = state?.doc.lineAt(state.selection.main.head).number ?? 1
  const current = items?.filter(item => item.line <= line && item.endLine >= line).at(-1)
  return (
    <div role="group" aria-label="Symbols and line ranges" className="glimpse-symbols" onKeyDown={onKeyDown}>
      {items?.length === 0 && <p>No named symbols. Choose Source to read the file.</p>}
      {items?.map((item, index) => (
        <button type="button" key={index} onClick={() => open(item.line)}
          ref={current === item ? active : null} aria-current={current === item}>
          <small>{item.kind}</small><span>{item.name}</span>
          <small>{item.line === item.endLine ? item.line : `${item.line}–${item.endLine}`}</small>
        </button>
      ))}
    </div>
  )
}
