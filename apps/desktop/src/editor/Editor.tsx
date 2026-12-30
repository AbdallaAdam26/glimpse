import { createPortal } from 'react-dom'
import { useLayoutEffect, useRef, useState } from 'react'
import type { EditorAction } from './editorActions'
import type { JumpHistoryItem } from './locationHistory'
import { useJumpHistory } from './useJumpHistory'
import { useEditorActions } from './useEditorActions'
import { Toolbar, SymbolList } from './ReadingControls'
import { useBuffer, type BufferProps } from './useBuffer'
import { restoreRevision, type RestoreRequest } from './restoreRevision'
import { useSearchHit, type SearchHitProps } from './useSearchHit'
import { reviewMessage } from './folds'
import { previewLimit } from './preview'
import { validPosition } from './readingPosition'
import { defaultReadingKeys, isReadingKeys, type ReadingKeys } from './readingKeys'
import { supportsContext } from './languages'
import './editor.css'

type Props = BufferProps & SearchHitProps & {
  toolsHost?: HTMLElement | null
  onEditsChange?: (edits: { undo: boolean, redo: boolean }) => void
  distractionFree?: boolean
  readingKeys?: ReadingKeys
  onJumpHistory?: (items: JumpHistoryItem[]) => void
  onBrowseBlocks?: () => void
  restore?: RestoreRequest
  onRestoreResult?: (requestId: number, error?: string) => void
  jumpTo?: { line: number, requestId: number, offset?: number }
  command?: { action: EditorAction, requestId: number }
}

export default function Editor(props: Props) {
  return <BufferView key={props.path} {...props} />
}

function BufferView(props: Props) {
  const { jumpTo, command, restore, onPositionChange, onEditsChange } = props
  const [initialPosition] = useState(() =>
    props.startEditing || props.searchHit ? undefined : validPosition(props.initialPosition))
  const onBrowseBlocks = supportsContext(props.path) ? props.onBrowseBlocks : undefined
  const previewLines = previewLimit(props.previewLines)
  const initialLevel = props.startEditing ? 4 : initialPosition?.level ?? props.initialLevel ?? 3
  const { host, editor, edits, collapsed, review, supported, positions, refreshHistory, observe } = useBuffer({ ...props, initialPosition, initialLevel, previewLines })
  const { level, controls, act, open, jump, navigate, exit, selected, showSource, resume } =
    useEditorActions(editor, supported, initialLevel, previewLines, props.path)
  useLayoutEffect(() => { onEditsChange?.(edits) }, [edits, onEditsChange])
  useJumpHistory(editor, refreshHistory, resume, props.onJumpHistory)
  const readingKeys = isReadingKeys(props.readingKeys) ? props.readingKeys : defaultReadingKeys
  const navigation = { act, exit, onBrowseBlocks, readingKeys }
  const [enteringTools, setEnteringTools] = useState(false)
  const lastRestore = useRef<number | undefined>(undefined)
  const lastJump = useRef<number | undefined>(undefined)
  const lastRequest = useRef<number | undefined>(undefined)

  useLayoutEffect(() => {
    if (!jumpTo || lastJump.current === jumpTo.requestId) return
    lastJump.current = jumpTo.requestId
    open(jumpTo.line, jumpTo.offset)
  }, [jumpTo?.requestId])

  useLayoutEffect(() => {
    if (!command || command.requestId === lastRequest.current) return
    lastRequest.current = command.requestId
    act(command.action)
  }, [command?.requestId])

  useLayoutEffect(() => {
    if (!restore || restore.requestId === lastRestore.current || !editor.current) return
    lastRestore.current = restore.requestId
    const error = restoreRevision(editor.current, restore)
    if (!error) showSource()
    props.onRestoreResult?.(restore.requestId, error)
  }, [restore?.requestId])

  useLayoutEffect(() => {
    if (!enteringTools) return
    navigate()
    setEnteringTools(false)
  }, [enteringTools])

  useSearchHit(editor, jump, props)

  useLayoutEffect(() => {
    if (editor.current) return positions.listen(editor.current.state, level, onPositionChange)
  }, [level, onPositionChange, positions])

  const toolbar = <Toolbar collapsed={collapsed} edits={edits} readOnly={props.readOnly} controls={controls} level={supported ? level : null} {...navigation} />
  return (
    <div className="glimpse-editor" data-reading-level={level}
      data-distraction-free={props.distractionFree && !enteringTools || undefined}>
      {props.toolsHost ? createPortal(toolbar, props.toolsHost) : toolbar}
      {review && level !== 1 && <div className="glimpse-review">{reviewMessage}</div>}
      {level === 1 && <SymbolList editor={editor} observe={observe} {...navigation} selected={selected} open={open} />}
      <div className="glimpse-buffer" ref={host} inert={level === 1}
        onKeyDownCapture={event => {
          if (event.nativeEvent.isComposing || event.keyCode === 229 || editor.current?.composing) return
          if (supported && event.key === 'F6' && event.target === editor.current?.contentDOM &&
              !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
            event.preventDefault()
            if (!event.repeat) {
              if (props.distractionFree) setEnteringTools(true)
              else navigate()
            }
          }
          if (review && event.repeat && (event.key.length === 1 || ['Delete', 'Backspace', 'Enter'].includes(event.key))) {
            event.preventDefault()
            event.stopPropagation()
          }
        }}
      />
    </div>
  )
}
