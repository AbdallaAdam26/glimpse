import { compactFind } from './compactFind'
import { readingKeymap } from './readingProgress'
import { useLayoutEffect, useRef } from 'react'
import { historyKeymap, standardKeymap } from '@codemirror/commands'
import { bracketMatching, foldedRanges } from '@codemirror/language'
import { search, searchKeymap } from '@codemirror/search'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { mountEditor } from './mountEditor'
import { blockExtension, updateTreatment, type BlockTreatment } from './blockTreatment'
import { focusExtension, updateFocus, type FocusDimming } from './focusDimming'
import { dispatchSafely, folding } from './folds'
import { readingLanguage, supportsReading } from './languages'
import { displayExtensions, updateDisplay, type ReaderDisplay } from './readerDisplay'
import { previewLimit, type PreviewLines } from './preview'
import { changeLevel, finishReading } from './reading'
import { sourceAccess } from './sourceAccess'
import { plainTextMetrics, syntaxColors } from './syntaxColors'
import { matchTarget, selectTarget, type TargetRequest } from './textTarget'
import './editor.css'

type Props = {
  path: string
  text: string
  display?: ReaderDisplay
  level?: 2 | 3 | 4
  previewLines?: PreviewLines
  blockTreatment?: BlockTreatment
  focusDimming?: FocusDimming
  target?: TargetRequest
  onTargetResult?: (requestId: number, error?: string) => void
}

export function ReferenceEditor({ path, text, display, blockTreatment, focusDimming, level, previewLines, target, onTargetResult }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const lastTarget = useRef<number | undefined>(undefined)
  const supported = supportsReading(path)
  const density = supported && (level === 2 || level === 3) ? level : 4
  const limit = density === 3 ? previewLimit(previewLines) : 3

  useLayoutEffect(() => {
    const state = EditorState.create({
      doc: text,
      extensions: [
        sourceAccess(true), displayExtensions(path, display),
        supported ? [
          readingLanguage(path), syntaxColors, bracketMatching(), folding, focusExtension(focusDimming), blockExtension(blockTreatment),
        ] : plainTextMetrics,
        search({ top: true }), compactFind,
        keymap.of([...searchKeymap, ...historyKeymap, ...readingKeymap, ...standardKeymap]),
        EditorView.contentAttributes.of({ 'aria-label': 'Reference · ' + path, spellcheck: 'false' }),
      ],
    })
    const view = mountEditor({ parent: host.current!, state, dispatchTransactions: dispatchSafely })
    editor.current = view
    lastTarget.current = undefined
    return () => {
      editor.current = null
      view.destroy()
    }
  }, [path, text])

  useLayoutEffect(() => {
    if (editor.current) updateDisplay(editor.current, path, display)
  }, [path, display])

  useLayoutEffect(() => {
    if (supported && editor.current) updateTreatment(editor.current, blockTreatment)
  }, [supported, blockTreatment])

  useLayoutEffect(() => {
    if (supported && editor.current) updateFocus(editor.current, focusDimming)
  }, [supported, focusDimming])

  useLayoutEffect(() => {
    const view = editor.current
    if (!view || density === 4 && !foldedRanges(view.state).size) return
    const keep = (!target || target.requestId === lastTarget.current) && view.state.selection.main.to > 0
    changeLevel(view, density, limit, keep)
  }, [path, text, density, limit])

  useLayoutEffect(() => {
    const view = editor.current
    if (!view || !target || target.requestId === lastTarget.current) return
    lastTarget.current = target.requestId
    const selection = matchTarget(view.state.doc, target, 'The target no longer matches this reference.')
    if (typeof selection === 'string') return void onTargetResult?.(target.requestId, selection)
    selectTarget(view, selection)
    onTargetResult?.(target.requestId)
  }, [path, text, target?.requestId])

  useLayoutEffect(() => {
    const view = editor.current
    if (view) return finishReading(view, density, limit)
  }, [path, text, density, limit, target?.requestId])

  return <div className="glimpse-buffer glimpse-reference" ref={host} />
}
