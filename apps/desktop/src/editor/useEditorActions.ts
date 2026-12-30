import { flushSync } from 'react-dom'
import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { EditorView } from '@codemirror/view'
import { commands, levels, type EditorAction } from './editorActions'
import { completeSymbol } from './localCompletions'
import { editLines, isLineEdit } from './lineEdits'
import { expandSyntaxSelection } from './expandSyntaxSelection'
import { revealCurrentBlock, selectBlockMatches, selectCurrentBlock } from './selectCurrentBlock'
import { copySelection } from './copySelection'
import { jumpToIssue } from './syntaxIssues'
import { blockNavigation, releaseInactiveSelection } from './blockNavigation'
import type { PreviewLines } from './preview'
import { changeLevel, finishReading, type Level } from './reading'
import { jumpToLine, restoreLocation } from './navigation'

const rangeActions = { revealCurrentBlock, selectCurrentBlock, selectBlockMatches, expandSyntaxSelection }

type Command = (view: EditorView) => void

export function useEditorActions(editor: RefObject<EditorView | null>, supported: boolean,
  initial: Level, previewLines: PreviewLines, path: string) {
  const [level, setLevel] = useState<Level>(supported ? initial : 4)
  const [selected, setSelected] = useState<number>()
  const [blocks] = useState(blockNavigation)
  const activeLimit = level === 3 ? previewLines : 3
  const applied = useRef(previewLines)
  const visibleLevel = useRef<Level>(initial === 1 ? 4 : initial)
  const pending = useRef<{ command: Command, expand: boolean } | null>(null)
  const controls = useRef<HTMLDivElement>(null)

  function navigate(next = level, keyboard = true) {
    const button = controls.current?.querySelector<HTMLButtonElement>(`[data-level="${next}"]`)
    button?.focus(keyboard ? { focusVisible: true } : undefined)
    const view = editor.current
    if (keyboard && button?.matches(':focus') && view && !view.state.readOnly) releaseInactiveSelection(view)
  }

  function run(command: Command, fromOutline: 'source' | 'jump' | 'resume' = 'source') {
    blocks.cancel()
    const view = editor.current
    if (!view) return
    if (level === 1) {
      pending.current = { command, expand: fromOutline === 'source' && visibleLevel.current !== 4 }
      setLevel(fromOutline === 'resume' ? visibleLevel.current : 4)
    } else {
      view.focus()
      command(view)
    }
  }

  function act(action: EditorAction, navigating = false) {
    const view = editor.current
    if (!view) return
    if (action === 'completeSymbol') {
      if (level !== 1) completeSymbol(view)
      return
    }
    if (action === 'copyVisibleSelection' || action === 'copyExactSelection') {
      return run(view => copySelection(view, action === 'copyExactSelection'), 'resume')
    }
    if (action === 'nextSyntaxIssue' || action === 'previousSyntaxIssue') {
      return run(view => jumpToIssue(view, supported, action === 'nextSyntaxIssue'), 'jump')
    }
    if (isLineEdit(action)) {
      if (!view.state.readOnly) run(view => editLines(view, action), 'jump')
      return
    }
    if (action === 'revealCurrentBlock' || action === 'selectCurrentBlock' ||
        action === 'selectBlockMatches' || action === 'expandSyntaxSelection') {
      if (view.compositionStarted) return
      const apply = rangeActions[action](view.state, path)
      if (apply) run(apply, 'resume')
      return
    }
    if (action === 'selectNextOccurrence') return run(commands[action], 'jump')
    if (view.state.readOnly && (action === 'undo' || action === 'redo')) return
    if (action === 'back' || action === 'forward') return run(view => restoreLocation(view, action), 'resume')
    if (action === 'find' || action === 'undo' || action === 'redo') return run(commands[action])
    if (!supported) return view.focus()
    if (action === 'nextBlock' || action === 'previousBlock') {
      if (level === 1) navigate()
      else if (!navigating) view.focus()
      blocks.move(view, action === 'nextBlock' ? 1 : -1, setSelected)
    } else if (action === 'foldAll' || action === 'unfoldAll' || action === 'toggleFold') {
      blocks.cancel()
      if (!navigating) return run(commands[action])
      if (level !== 1) return commands[action](view)
      run(view => {
        commands[action](view)
        navigate(4)
      })
    } else {
      blocks.cancel()
      const next = levels[action]
      if (next !== 1) {
        visibleLevel.current = next
        if (next === 3) applied.current = previewLines
        changeLevel(view, next, previewLines)
      }
      setSelected(undefined)
      setLevel(next)
      navigate(next, navigating)
    }
  }

  useLayoutEffect(() => blocks.cancel, [blocks])

  useLayoutEffect(() => {
    if (level !== 3 || !editor.current || applied.current === previewLines) return
    applied.current = previewLines
    changeLevel(editor.current, level, previewLines)
  }, [level, previewLines])

  useLayoutEffect(() => {
    if (level === 1) navigate()
    if (level === 1 || !pending.current || !editor.current) return
    const { command, expand } = pending.current
    pending.current = null
    if (expand) changeLevel(editor.current, level, previewLines)
    visibleLevel.current = level
    run(command)
  }, [level])

  useLayoutEffect(() => {
    const view = editor.current
    if (!view) return
    return finishReading(view, level, activeLimit)
  }, [level, activeLimit])

  return {
    controls, level, selected, navigate, act,
    showSource() {
      visibleLevel.current = 4
      setSelected(undefined)
      setLevel(4)
      run(view => view.focus(), 'jump')
    },
    resume(command: Command) {
      if (level === 1) flushSync(() => run(command, 'resume'))
      else run(command, 'resume')
    },
    jump: (command: Command) => run(command, 'jump'),
    open: (line: number, offset?: number) => run(view => jumpToLine(view, line, offset), 'jump'),
    exit: () => run(view => view.focus()),
  }
}
