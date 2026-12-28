import { useLayoutEffect, useRef } from 'react'
import type { EditorAction } from './editorActions'
import { useEditorActions } from './useEditorActions'
import { Toolbar, SymbolList } from './ReadingControls'
import { useBuffer, type BufferProps } from './useBuffer'
import { reviewMessage } from './folds'
import './editor.css'

type Props = BufferProps & {
  jumpTo?: { line: number, requestId: number }
  command?: { action: EditorAction, requestId: number }
}

export default function Editor(props: Props) {
  return <BufferView key={props.path} {...props} />
}

function BufferView(props: Props) {
  const { jumpTo, command, initialLevel = 3 } = props
  const { host, editor, review, supported } = useBuffer(props)
  const { level, controls, act, open, navigate, exit, selected } = useEditorActions(editor, supported, initialLevel)
  const lastJump = useRef<number | undefined>(undefined)
  const lastRequest = useRef<number | undefined>(undefined)

  useLayoutEffect(() => {
    if (!jumpTo || lastJump.current === jumpTo.requestId) return
    lastJump.current = jumpTo.requestId
    open(jumpTo.line)
  }, [jumpTo?.requestId])

  useLayoutEffect(() => {
    if (!command || command.requestId === lastRequest.current) return
    lastRequest.current = command.requestId
    act(command.action)
  }, [command?.requestId])

  return (
    <div className="glimpse-editor" data-reading-level={level}>
      <Toolbar controls={controls} level={supported ? level : null} act={act} exit={exit} />
      {review && level !== 1 && <div className="glimpse-review">{reviewMessage}</div>}
      {level === 1 && <SymbolList editor={editor} act={act} exit={exit} selected={selected} open={open} />}
      <div className="glimpse-buffer" ref={host} inert={level === 1}
        onKeyDownCapture={event => {
          if (event.nativeEvent.isComposing || event.keyCode === 229 || editor.current?.composing) return
          if (supported && event.key === 'F6' && event.target === editor.current?.contentDOM &&
              !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
            event.preventDefault()
            if (!event.repeat) navigate()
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
