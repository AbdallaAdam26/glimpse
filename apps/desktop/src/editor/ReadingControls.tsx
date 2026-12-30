import { currentSymbol, outlineTarget } from './outline'
import { ToolButton } from './ToolButton'
import { useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from 'react'
import { levelActions, levels, type EditorAction } from './editorActions'
import type { EditorView } from '@codemirror/view'
import type { OutlineListener } from './bufferDigest'
import { useOutlineRows } from './useOutlineRows'
import { defaultReadingKeys, type ReadingKeys } from './readingKeys'
import type { Level } from './reading'

const names = ['Symbol outline', 'Summary', 'Preview', 'Source']
type Act = (action: EditorAction, navigating?: boolean) => void

type Navigation = {
  act: Act
  exit: () => void
  onBrowseBlocks?: () => void
  readingKeys: ReadingKeys
}

function navigationHint({ readingKeys: keys, onBrowseBlocks }: Navigation) {
  const browse = onBrowseBlocks ? `, ${keys.browseBlocks} to browse block summaries` : ''
  return `${keys.nextBlock} for next block, ${keys.previousBlock} for previous block, arrows to move, Space to fold${browse}`
}

function readingKey(event: KeyboardEvent, { act, exit, readingKeys: keys, onBrowseBlocks }: Navigation) {
  if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey ||
      event.nativeEvent.isComposing || event.keyCode === 229) return
  const key = /^[A-Z]$/.test(event.key) ? event.key.toLowerCase() : event.key
  if (onBrowseBlocks && key === keys.browseBlocks) {
    event.preventDefault()
    if (!event.repeat) onBrowseBlocks()
    return
  }
  if (key === 'Escape' || key === 'F6') {
    event.preventDefault()
    if (!event.repeat) exit()
    return
  }
  let action: EditorAction | undefined = levelActions.find(action => keys[action] === key)
  if (key === keys.nextBlock || key === 'ArrowDown' || key === 'ArrowRight') action = 'nextBlock'
  if (key === keys.previousBlock || key === 'ArrowUp' || key === 'ArrowLeft') action = 'previousBlock'
  if (key === ' ' && (event.target as Element).closest('[aria-pressed=true], [aria-current=true]')) action = 'toggleFold'
  if (!action) return
  event.preventDefault()
  if (action !== 'toggleFold' || !event.repeat) act(action, true)
}

type Tools = Navigation & {
  collapsed: boolean
  edits: { undo: boolean, redo: boolean }
  readOnly?: boolean
  controls: RefObject<HTMLDivElement | null>
  level: Level | null
}

export function Toolbar(props: Tools) {
  const { controls, level, act, readingKeys, readOnly, edits } = props
  const hint = navigationHint(props)
  const customNavigation = readingKeys.nextBlock !== defaultReadingKeys.nextBlock ||
    readingKeys.previousBlock !== defaultReadingKeys.previousBlock ||
    (props.onBrowseBlocks && readingKeys.browseBlocks !== defaultReadingKeys.browseBlocks)
  return (
    <div className="glimpse-tools" role="group" aria-label="Editor actions"
      onKeyDown={event => {
        if (event.defaultPrevented || event.nativeEvent.isComposing) return
        if (event.key === 'Escape' || event.key === 'F6') readingKey(event, props)
        if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'f') {
          event.preventDefault()
          if (!event.repeat) act('find')
        }
      }}>
      {level &&
        <div className="glimpse-levels" role="group" aria-label="Reading level" aria-description={hint} ref={controls}
          onKeyDown={event => readingKey(event, props)}>
          {levelActions.map(action => {
            const number = levels[action]
            const shortcut = readingKeys[action]
            return (
              <button key={number} type="button" data-level={number} aria-pressed={level === number}
                aria-label={names[number - 1]} aria-keyshortcuts={shortcut}
                title={`${shortcut} · ${names[number - 1]} · F6 to navigate${customNavigation ? ' · ' + hint : ''}`}
                onClick={() => act(action)}>
                {shortcut}<span>{number === 1 ? 'Outline' : names[number - 1]}</span>
              </button>
            )
          })}
        </div>}
      <div className="glimpse-tool-actions">
        {(edits.undo || edits.redo) && <div>
          <ToolButton tool="undo" disabled={readOnly || !edits.undo} act={act} />
          <ToolButton tool="redo" disabled={readOnly || !edits.redo} act={act} />
        </div>}
        <div>
          {level && <ToolButton tool={props.collapsed ? 'unfoldAll' : 'foldAll'} act={act} />}
          <ToolButton tool="find" act={act} />
        </div>
      </div>
    </div>
  )
}

type ListProps = Navigation & {
  editor: RefObject<EditorView | null>
  observe: (listener: OutlineListener) => () => void
  open: (line: number, offset?: number) => void
  selected?: number
}

export function SymbolList(props: ListProps) {
  const { editor, open, selected } = props
  const { items, list, describe } = useOutlineRows(props.observe)
  const active = useRef<HTMLButtonElement>(null)
  const ready = !!items?.length
  useLayoutEffect(() => {
    if (selected !== undefined) active.current?.focus({ preventScroll: true })
    active.current?.scrollIntoView({ block: 'nearest' })
  }, [ready, selected])
  const state = editor.current?.state
  const line = state?.doc.lineAt(state.selection.main.head).number ?? 1
  const current = selected !== undefined ? items?.[selected] : currentSymbol(items ?? [], line, state?.selection.main.head ?? 0)
  return (
    <div role="group" aria-label="Symbols and line ranges" aria-description={navigationHint(props)}
      ref={list} className="glimpse-symbols" onKeyDown={event => readingKey(event, props)}>
      {items?.length === 0 && <p>No named symbols. Choose Source to read the file.</p>}
      {items?.map((item, index) => {
        const { range, offset } = outlineTarget(items, index)
        const detail = describe(item, state?.doc)
        return (
          <button type="button" key={index} onClick={() => open(item.line, offset)}
            ref={current === item ? active : null} aria-current={current === item} aria-description={detail?.title}>
            <small>{item.kind}</small><span>{item.name}</span>
            <small>{range}</small>
            {detail && <span className="glimpse-outline-summary" aria-hidden="true"
              data-tradeoff={detail.marked || undefined} title={detail.title}>{detail.text}</span>}
          </button>
        )
      })}
    </div>
  )
}
