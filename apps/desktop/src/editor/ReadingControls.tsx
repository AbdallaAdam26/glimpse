import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { levelActions, levels, type EditorAction } from './editorActions'
import type { EditorView } from '@codemirror/view'
import { outlineUpdates } from './outlineUpdates'
import type { OutlineItem } from './outline'
import type { Level } from './reading'

const names = ['Symbol outline', 'Summary', 'Preview', 'Source']
type Act = (action: EditorAction, navigating?: boolean) => void

function readingKey(event: KeyboardEvent, act: Act, exit: () => void, onBrowseBlocks?: () => void) {
  if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey ||
      event.nativeEvent.isComposing || event.keyCode === 229) return
  const key = event.key
  if (onBrowseBlocks && (key === 'b' || key === 'B')) {
    event.preventDefault()
    if (!event.repeat) onBrowseBlocks()
    return
  }
  if (key === 'Escape' || key === 'F6') {
    event.preventDefault()
    if (!event.repeat) exit()
    return
  }
  let action: EditorAction | undefined
  if (key === 'j' || key === 'ArrowDown' || key === 'ArrowRight') action = 'nextBlock'
  if (key === 'k' || key === 'ArrowUp' || key === 'ArrowLeft') action = 'previousBlock'
  if (key === ' ' && (event.target as Element).closest('[aria-pressed=true], [aria-current=true]')) action = 'toggleFold'
  if (/^[1-4]$/.test(key)) action = levelActions[Number(key) - 1]
  if (!action) return
  event.preventDefault()
  if (action !== 'toggleFold' || !event.repeat) act(action, true)
}

type Tools = {
  readOnly?: boolean
  controls: RefObject<HTMLDivElement | null>
  level: Level | null
  act: Act
  exit: () => void
  onBrowseBlocks?: () => void
}

export function Toolbar({ controls, level, act, exit, onBrowseBlocks, readOnly }: Tools) {
  return (
    <div className="glimpse-tools" role="group" aria-label="Editor actions"
      onKeyDown={event => {
        if (!event.defaultPrevented && (event.key === 'Escape' || event.key === 'F6')) readingKey(event, act, exit)
      }}>
      {level && <>
        <div className="glimpse-levels" role="group" aria-label="Reading level" ref={controls}
          onKeyDown={event => readingKey(event, act, exit, onBrowseBlocks)}>
          {levelActions.map(action => {
            const number = levels[action]
            return (
              <button key={number} type="button" data-level={number} aria-pressed={level === number}
                aria-label={names[number - 1]} aria-keyshortcuts={String(number)}
                title={`${number} · ${names[number - 1]} (F6 to navigate, j/k or arrows to move, Space to fold, ${onBrowseBlocks ? 'B to browse block summaries, ' : ''}Esc to ${readOnly ? 'return to source' : 'edit'})`}
                onClick={() => act(action)}>
                {number}<span>{number === 1 ? 'Outline' : names[number - 1]}</span>
              </button>
            )
          })}
        </div>
        <button type="button" onClick={() => act('foldAll')}>Fold all</button>
      </>}
      <button type="button" onClick={() => act('find')}>Find</button>
      <button type="button" disabled={readOnly} onClick={() => act('undo')}>Undo</button>
      <button type="button" disabled={readOnly} onClick={() => act('redo')}>Redo</button>
    </div>
  )
}

type ListProps = {
  editor: RefObject<EditorView | null>
  open: (line: number) => void
  act: Act
  selected?: number
  exit: () => void
  onBrowseBlocks?: () => void
}

export function SymbolList({ editor, open, act, exit, onBrowseBlocks, selected }: ListProps) {
  const [items, setItems] = useState<OutlineItem[] | null>(null)
  const active = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const updates = outlineUpdates(setItems)
    updates.refresh(editor.current!.state)
    return updates.cancel
  }, [editor])
  useLayoutEffect(() => {
    if (selected !== undefined) active.current?.focus({ preventScroll: true })
    active.current?.scrollIntoView({ block: 'nearest' })
  }, [items, selected])
  const state = editor.current?.state
  const line = state?.doc.lineAt(state.selection.main.head).number ?? 1
  const current = selected !== undefined ? items?.[selected] : items?.filter(item => item.line <= line && item.endLine >= line).at(-1)
  return (
    <div role="group" aria-label="Symbols and line ranges" className="glimpse-symbols" onKeyDown={event => readingKey(event, act, exit, onBrowseBlocks)}>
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
