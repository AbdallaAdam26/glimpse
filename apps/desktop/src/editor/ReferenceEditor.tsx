import { useLayoutEffect, useRef } from 'react'
import { historyKeymap, standardKeymap } from '@codemirror/commands'
import { bracketMatching, foldGutter, foldKeymap } from '@codemirror/language'
import { search, searchKeymap } from '@codemirror/search'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { focusExtension, updateFocus, type FocusDimming } from './focusDimming'
import { dispatchSafely, folding } from './folds'
import { readingLanguage, supportsReading } from './languages'
import { displayExtensions, updateDisplay, type ReaderDisplay } from './readerDisplay'
import { sourceAccess } from './sourceAccess'
import { syntaxColors } from './syntaxColors'
import './editor.css'

type Props = {
  path: string
  text: string
  display?: ReaderDisplay
  focusDimming?: FocusDimming
}

export function ReferenceEditor({ path, text, display, focusDimming }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const supported = supportsReading(path)

  useLayoutEffect(() => {
    const state = EditorState.create({
      doc: text,
      extensions: [
        sourceAccess(true), displayExtensions(display),
        supported ? [
          readingLanguage(path), syntaxColors, bracketMatching(), folding, foldGutter(), focusExtension(focusDimming),
        ] : [],
        search({ top: true }),
        keymap.of([...searchKeymap, ...historyKeymap, ...foldKeymap, ...standardKeymap]),
        EditorView.contentAttributes.of({ 'aria-label': 'Reference · ' + path, spellcheck: 'false' }),
      ],
    })
    const view = new EditorView({ parent: host.current!, state, dispatchTransactions: dispatchSafely })
    editor.current = view
    return () => {
      editor.current = null
      view.destroy()
    }
  }, [path, text])

  useLayoutEffect(() => {
    if (editor.current) updateDisplay(editor.current, display)
  }, [display?.wrap, display?.lineNumbers, display?.activeLine, display?.whitespace])

  useLayoutEffect(() => {
    if (supported && editor.current) updateFocus(editor.current, focusDimming)
  }, [supported, focusDimming])

  return <div className="glimpse-buffer glimpse-reference" ref={host} />
}
