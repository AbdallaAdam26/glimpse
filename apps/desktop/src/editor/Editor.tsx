import { useLayoutEffect, useRef, useState } from 'react'
import type { EditorView } from '@codemirror/view'
import { jumpToLine } from './navigation'
import { changeLevel, finishReading, type Level } from './reading'
import { Toolbar, SymbolList } from './ReadingControls'
import { useBuffer, type BufferProps } from './useBuffer'
import { reviewMessage } from './folds'
import './editor.css'

type Props = BufferProps & { jumpTo?: { line: number, requestId: number } }
type Command = (view: EditorView) => void

export default function Editor(props: Props) {
  return <BufferView key={props.path} {...props} />
}

function BufferView(props: Props) {
  const { jumpTo, initialLevel = 3 } = props
  const { host, editor, review, supported } = useBuffer(props)
  const [level, setLevel] = useState<Level>(supported ? initialLevel : 4)
  const pending = useRef<Command | null>(null)
  const controls = useRef<HTMLDivElement>(null)

  function choose(next: Level) {
    if (next !== 1 && editor.current) changeLevel(editor.current, next)
    setLevel(next)
    controls.current?.querySelector<HTMLButtonElement>(`[data-level="${next}"]`)?.focus()
  }

  function run(command: Command) {
    const view = editor.current
    if (!view) return
    if (level === 1) {
      pending.current = command
      setLevel(4)
    } else {
      view.focus()
      command(view)
    }
  }

  useLayoutEffect(() => {
    if (level === 1) controls.current?.querySelector<HTMLButtonElement>('[data-level="1"]')?.focus()
    const command = pending.current
    if (level === 1 || !command || !editor.current) return
    pending.current = null
    changeLevel(editor.current, level)
    run(command)
  }, [level])

  useLayoutEffect(() => {
    if (editor.current) return finishReading(editor.current, level)
  }, [level])

  useLayoutEffect(() => {
    if (jumpTo) run(view => jumpToLine(view, jumpTo.line))
  }, [jumpTo?.line, jumpTo?.requestId])

  return (
    <div className="glimpse-editor" data-reading-level={level}>
      <Toolbar controls={controls} level={supported ? level : null} choose={choose} run={run} />
      {review && level !== 1 && <div className="glimpse-review">{reviewMessage}</div>}
      {level === 1 && <SymbolList editor={editor} choose={choose} exit={() => run(view => view.focus())}
        open={line => run(view => jumpToLine(view, line))} />}
      <div className="glimpse-buffer" ref={host} inert={level === 1}
        onKeyDownCapture={event => {
          if (supported && event.key === 'F6' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            controls.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus()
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
