import { useLayoutEffect, useRef, useState } from 'react'
import { defaultKeymap, history, historyKeymap, indentWithTab, redo, undo } from '@codemirror/commands'
import { javascript } from '@codemirror/lang-javascript'
import {
  bracketMatching, foldAll, foldGutter, foldKeymap, HighlightStyle, syntaxHighlighting, unfoldAll,
} from '@codemirror/language'
import { openSearchPanel, search, searchKeymap } from '@codemirror/search'
import { EditorState } from '@codemirror/state'
import { EditorView, highlightActiveLine, keymap, lineNumbers } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import { lineEndings } from './endings'
import { dispatchSafely, folding, preview, reviewMessage } from './folds'
import { jumpToLine } from './navigation'
import type { OutlineItem } from './outline'
import { outlineUpdates } from './outlineUpdates'
import './editor.css'

type Props = {
  initialText: string
  path: string
  onChange: (text: string) => void
  onOutlineChange?: (items: OutlineItem[]) => void
  jumpTo?: { line: number, requestId: number }
}

const colors = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--kw, #c5a5eb)' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--accent, #9cc5fe)' },
  { tag: [tags.typeName, tags.className], color: 'var(--type, #87cbcc)' },
  { tag: tags.string, color: 'var(--string, #e8bb8c)' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--num, #e3a9a2)' },
  { tag: tags.comment, color: 'var(--dim, #9ba2ab)', fontStyle: 'italic' },
])

export default function Editor(props: Props) {
  return <BufferView key={props.path} {...props} />
}

function BufferView({ initialText, path, onChange, onOutlineChange, jumpTo }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const notify = useRef(onChange)
  const publish = useRef(onOutlineChange)
  const [updates] = useState(() => outlineUpdates(items => publish.current?.(items)))
  const [review, setReview] = useState(false)
  const supported = /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(path)

  useLayoutEffect(() => {
    notify.current = onChange
    publish.current = onOutlineChange
  }, [onChange, onOutlineChange])

  useLayoutEffect(() => {
    const endings = lineEndings(initialText)
    const state = EditorState.create({
      doc: initialText,
      extensions: [
        EditorView.theme({}, { dark: true }),
        endings.extensions, history(), lineNumbers(), highlightActiveLine(),
        EditorState.allowMultipleSelections.of(true),
        supported ? [
          javascript({ typescript: /\.[cm]?tsx?$/i.test(path), jsx: /\.[jt]sx$/i.test(path) }),
          syntaxHighlighting(colors), bracketMatching(), folding, foldGutter(),
        ] : [],
        search({ top: true }),
        keymap.of([...searchKeymap, ...historyKeymap, ...foldKeymap, ...defaultKeymap, indentWithTab]),
        EditorView.contentAttributes.of({ 'aria-label': path, spellcheck: 'false' }),
        EditorView.updateListener.of(update => {
          if (update.docChanged) {
            notify.current(endings.serialize(update.state))
            if (supported && publish.current) updates.refresh(update.state)
          }
          if (update.docChanged || update.selectionSet) setReview(false)
          if (update.transactions.some(tr => tr.effects.some(effect =>
            effect.is(EditorView.announce) && effect.value === reviewMessage))) setReview(true)
        }),
      ],
    })
    const view = new EditorView({
      parent: host.current!,
      state: supported ? preview(state).state : state,
      dispatchTransactions: dispatchSafely,
    })
    editor.current = view
    return () => {
      editor.current = null
      view.destroy()
    }
  }, [])

  const outlineEnabled = !!onOutlineChange
  useLayoutEffect(() => {
    if (!outlineEnabled) return
    if (supported) updates.refresh(editor.current!.state)
    else publish.current?.([])
    return updates.cancel
  }, [outlineEnabled, supported, updates])

  useLayoutEffect(() => {
    if (jumpTo && editor.current) jumpToLine(editor.current, jumpTo.line)
  }, [jumpTo?.line, jumpTo?.requestId])

  function run(command: (view: EditorView) => void) {
    const view = editor.current
    if (!view) return
    view.focus()
    command(view)
  }

  return (
    <div className="glimpse-editor">
      <div className="glimpse-tools" role="group" aria-label="Editor actions">
        {supported && <>
          <button type="button" onClick={() => run(view => view.dispatch(preview(view.state)))}>Preview</button>
          <button type="button" onClick={() => run(view => { unfoldAll(view); foldAll(view) })}>Fold all</button>
          <button type="button" onClick={() => run(unfoldAll)}>Source</button>
        </>}
        <button type="button" onClick={() => run(openSearchPanel)}>Find</button>
        <button type="button" onClick={() => run(undo)}>Undo</button>
        <button type="button" onClick={() => run(redo)}>Redo</button>
      </div>
      {review && <div className="glimpse-review">{reviewMessage}</div>}
      <div
        className="glimpse-buffer"
        ref={host}
        onKeyDownCapture={event => {
          if (review && event.repeat && (event.key.length === 1 || ['Delete', 'Backspace', 'Enter'].includes(event.key))) {
            event.preventDefault()
            event.stopPropagation()
          }
        }}
      />
    </div>
  )
}
