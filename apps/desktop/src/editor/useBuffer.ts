import { useLayoutEffect, useRef, useState } from 'react'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { javascript } from '@codemirror/lang-javascript'
import {
  bracketMatching, foldGutter, foldKeymap, HighlightStyle, syntaxHighlighting,
} from '@codemirror/language'
import { search, searchKeymap } from '@codemirror/search'
import { EditorState } from '@codemirror/state'
import { EditorView, highlightActiveLine, keymap, lineNumbers } from '@codemirror/view'
import { tags } from '@lezer/highlight'
import type { BlockContext } from './blockContext'
import { contextUpdates } from './contextUpdates'
import { lineEndings } from './endings'
import { dispatchSafely, folding, reviewMessage } from './folds'
import { readingLevel, type Level } from './reading'
import type { OutlineItem } from './outline'
import { outlineUpdates } from './outlineUpdates'

export type BufferProps = {
  initialText: string
  path: string
  onChange: (text: string) => void
  onOutlineChange?: (items: OutlineItem[]) => void
  initialLevel?: Level
  onContextChange?: (context: BlockContext | null) => void
}

const colors = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--kw, #c5a5eb)' },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], color: 'var(--accent, #9cc5fe)' },
  { tag: [tags.typeName, tags.className], color: 'var(--type, #87cbcc)' },
  { tag: tags.string, color: 'var(--string, #e8bb8c)' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--num, #e3a9a2)' },
  { tag: tags.comment, color: 'var(--dim, #9ba2ab)', fontStyle: 'italic' },
])

export function useBuffer({ initialText, path, onChange, onOutlineChange, onContextChange, initialLevel = 3 }: BufferProps) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const notify = useRef(onChange)
  const publish = useRef(onOutlineChange)
  const [updates] = useState(() => outlineUpdates(items => publish.current?.(items)))
  const report = useRef(onContextChange)
  const [context] = useState(() => contextUpdates(value => report.current?.(value)))
  const [review, setReview] = useState(false)
  const supported = /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(path)

  useLayoutEffect(() => {
    notify.current = onChange
    publish.current = onOutlineChange
    report.current = onContextChange
  }, [onChange, onOutlineChange, onContextChange])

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
            context.changed()
            notify.current(endings.serialize(update.state))
            if (supported && publish.current) updates.refresh(update.state)
          }
          if (update.docChanged || update.selectionSet) {
            setReview(false)
            if (supported && report.current) context.refresh(update.state)
          }
          if (update.transactions.some(tr => tr.effects.some(effect =>
            effect.is(EditorView.announce) && effect.value === reviewMessage))) setReview(true)
        }),
      ],
    })
    const view = new EditorView({
      parent: host.current!,
      state: supported ? readingLevel(state, initialLevel).state : state,
      dispatchTransactions: dispatchSafely,
    })
    editor.current = view
    return () => {
      editor.current = null
      view.destroy()
    }
  }, [])

  const contextEnabled = !!onContextChange
  useLayoutEffect(() => {
    if (!contextEnabled) return
    if (supported) context.refresh(editor.current!.state)
    else report.current?.(null)
    return context.cancel
  }, [contextEnabled, supported, context])

  const outlineEnabled = !!onOutlineChange
  useLayoutEffect(() => {
    if (!outlineEnabled) return
    if (supported) updates.refresh(editor.current!.state)
    else publish.current?.([])
    return updates.cancel
  }, [outlineEnabled, supported, updates])

  return { editor, host, review, supported }
}
