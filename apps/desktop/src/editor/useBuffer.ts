import { editingKeymap } from './expandSyntaxSelection'
import { foldedAll, readingKeymap } from './readingProgress'
import { useLayoutEffect, useRef, useState } from 'react'
import { history, historyKeymap, indentWithTab, redoDepth, undoDepth } from '@codemirror/commands'
import { readingLanguage, supportsContext, supportsReading } from './languages'
import { bracketMatching, foldedRanges } from '@codemirror/language'
import { search, searchKeymap } from '@codemirror/search'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { mountEditor } from './mountEditor'
import { anchorUpdates } from './anchorUpdates'
import { commandFeedback } from './commandFeedback'
import { compactFind } from './compactFind'
import { completionExtension, updateCompletions } from './localCompletions'
import { pairExtension, updatePairs } from './smartPairs'
import { sourceAccess, updateAccess } from './sourceAccess'
import { plainTextMetrics, syntaxColors } from './syntaxColors'
import type { BlockDigest } from './blockDigest'
import { bufferDigest } from './bufferDigest'
import { fileSummaryExtension, type FileSummaries } from './fileSummaries'
import type { BlockContext } from './blockContext'
import { inlineSummaries, summaryField, type InlineSummary } from './inlineSummary'
import { evidenceField, updateEvidence } from './evidenceLine'
import { contextUpdates } from './contextUpdates'
import { availability, locationHistory, type LocationState } from './locationHistory'
import { lineEndings, serialize } from './endings'
import { dispatchSafely, folding, reviewMessage } from './folds'
import { replacementReview } from './replacementReview'
import { referenceHighlights } from './referenceHighlights'
import type { OpenImport, PeekImport } from './importAtCaret'
import { definitionPeek } from './definitionPeek'
import { blockExtension, updateTreatment, type BlockTreatment } from './blockTreatment'
import { focusExtension, updateFocus, type FocusDimming } from './focusDimming'
import { displayExtensions, updateDisplay, type ReaderDisplay } from './readerDisplay'
import type { PreviewLines } from './preview'
import type { Level } from './reading'
import { openingState, positionUpdates, type ReadingPosition } from './readingPosition'
import type { NoteAnchor } from './noteAnchor'
import type { OutlineItem } from './outline'
import { symbolTrailUpdates } from './symbolTrailUpdates'
import { syntaxIssues, type SyntaxIssue } from './syntaxIssues'
import { outlineUpdates } from './outlineUpdates'

export type BufferProps = {
  initialText: string
  path: string
  onChange: (text: string) => void
  onLocationChange?: (state: LocationState) => void
  onSymbolTrailChange?: (items: OutlineItem[]) => void
  onBlockDigest?: (digest: BlockDigest | null) => void
  onSyntaxIssues?: (items: SyntaxIssue[] | null) => void
  onOutlineChange?: (items: OutlineItem[]) => void
  initialLevel?: Level
  previewLines?: PreviewLines
  startEditing?: boolean
  initialPosition?: ReadingPosition
  onPositionChange?: (position: ReadingPosition) => void
  display?: ReaderDisplay
  blockTreatment?: BlockTreatment
  focusDimming?: FocusDimming
  readOnly?: boolean
  smartPairs?: boolean
  localCompletions?: boolean
  onAnchorChange?: (anchor: NoteAnchor | null) => void
  peekImport?: PeekImport
  openImport?: OpenImport
  inlineSummary?: InlineSummary
  fileSummaries?: FileSummaries
  fileTradeoffHints?: boolean
  evidenceLine?: number
  onContextChange?: (context: BlockContext | null) => void
}

export function useBuffer({
  initialText, path, display, blockTreatment, focusDimming, readOnly = false, smartPairs = false, onChange, onLocationChange, onOutlineChange,
  onBlockDigest, onSyntaxIssues, localCompletions = false, onSymbolTrailChange, peekImport, openImport, inlineSummary, fileSummaries, fileTradeoffHints, evidenceLine,
  onContextChange, onAnchorChange, initialLevel = 3, previewLines, initialPosition, startEditing,
}: BufferProps) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const location = useRef(onLocationChange)
  const refreshHistory = useRef<() => void>(undefined)
  const notify = useRef(onChange)
  const trail = useRef(onSymbolTrailChange)
  const [breadcrumbs] = useState(() => symbolTrailUpdates(items => trail.current?.(items)))
  const [digest] = useState(() => bufferDigest(editor, path))
  const issueList = useRef(onSyntaxIssues)
  const publish = useRef(onOutlineChange)
  const [updates] = useState(() => outlineUpdates(items => publish.current?.(items)))
  const [positions] = useState(positionUpdates)
  const caret = useRef(onAnchorChange)
  const [anchors] = useState(() => anchorUpdates(path, value => caret.current?.(value)))
  const [peek] = useState(() => definitionPeek(path))
  const report = useRef(onContextChange)
  const [summaries] = useState(() => inlineSummaries(editor))
  const [context] = useState(() => contextUpdates(path, value => {
    summaries.track(value)
    report.current?.(value)
  }))
  const [edits, setEdits] = useState({ undo: false, redo: false })
  const [collapsed, setCollapsed] = useState(false)
  const [review, setReview] = useState(false)
  const supported = supportsReading(path)
  const complete = supported && localCompletions && !readOnly
  const contextSupported = supportsContext(path)

  useLayoutEffect(() => {
    location.current = onLocationChange
    notify.current = onChange
    trail.current = onSymbolTrailChange
    issueList.current = onSyntaxIssues
    publish.current = onOutlineChange
    caret.current = onAnchorChange
    report.current = onContextChange
  }, [onChange, onLocationChange, onSyntaxIssues, onSymbolTrailChange, onOutlineChange, onContextChange, onAnchorChange])

  useLayoutEffect(() => {
    const state = EditorState.create({
      doc: initialText,
      extensions: [
        lineEndings(initialText), history(), locationHistory, evidenceField, sourceAccess(readOnly), displayExtensions(path, display),
        EditorState.allowMultipleSelections.of(true),
        supported ? [
          readingLanguage(path), focusExtension(focusDimming), blockExtension(blockTreatment),
          /\.(?:pyi|d\.[cm]?ts)$/i.test(path) ? [] : [referenceHighlights, peek.extension],
          syntaxColors, bracketMatching(), folding, summaryField, fileSummaryExtension,
        ] : plainTextMetrics,
        completionExtension(complete), pairExtension(path, smartPairs), search({ top: true }), compactFind, replacementReview, commandFeedback,
        keymap.of([...searchKeymap, ...historyKeymap, ...readingKeymap, ...editingKeymap(path), indentWithTab]),
        EditorView.contentAttributes.of({ 'aria-label': path, spellcheck: 'false' }),
        EditorView.domEventObservers({
          focus(_, view) {
            queueMicrotask(() => {
              if (view.hasFocus && !view.composing && !view.contentDOM.matches(':active')) view.focus()
            })
          },
        }),
        EditorView.updateListener.of(update => {
          if (supported) {
            for (const tr of update.transactions) {
              if (tr.effects.some(effect => effect.is(foldedAll))) setCollapsed(true)
              else if (tr.docChanged || foldedRanges(tr.startState) !== foldedRanges(tr.state)) setCollapsed(false)
            }
          }
          if ((location.current || refreshHistory.current) && update.startState.field(locationHistory) !== update.state.field(locationHistory)) {
            refreshHistory.current?.()
            const before = availability(update.startState)
            const after = availability(update.state)
            if (before.canBack !== after.canBack || before.canForward !== after.canForward) location.current?.(after)
          }
          if (update.docChanged) {
            const undo = undoDepth(update.state) > 0
            const redo = redoDepth(update.state) > 0
            if (undo !== (undoDepth(update.startState) > 0) || redo !== (redoDepth(update.startState) > 0)) {
              setEdits({ undo, redo })
            }
            if (contextSupported) context.changed()
            notify.current(serialize(update.state))
            digest.changed(update.state)
            issueList.current?.(syntaxIssues(update.state, supported))
            if (supported && publish.current) updates.refresh(update.state)
          }
          if (update.docChanged || update.selectionSet) {
            if (supported && trail.current) breadcrumbs.refresh(update.state)
            positions.refresh(update.state)
            setReview(false)
            if (caret.current) anchors.refresh(update.state)
            if (contextSupported && report.current) context.refresh(update.state)
          }
          if (update.state.field(replacementReview)) setReview(false)
          else if (update.transactions.some(tr => tr.effects.some(effect =>
            effect.is(EditorView.announce) && effect.value === reviewMessage))) setReview(true)
        }),
      ],
    })
    const view = mountEditor({
      parent: host.current!,
      ...openingState(state, supported ? initialLevel : 4, initialPosition, previewLines),
      dispatchTransactions: dispatchSafely,
    })
    editor.current = view
    if (startEditing && !readOnly) view.focus()
    return () => {
      editor.current = null
      view.destroy()
    }
  }, [])

  useLayoutEffect(() => {
    peek.configure(editor.current, peekImport, openImport)
  }, [peek, peekImport, openImport])

  useLayoutEffect(() => {
    if (editor.current) updateAccess(editor.current, readOnly)
    if (readOnly) setReview(false)
  }, [readOnly])

  useLayoutEffect(() => {
    if (editor.current) updateCompletions(editor.current, complete)
  }, [complete])

  useLayoutEffect(() => {
    if (editor.current) updatePairs(editor.current, path, smartPairs)
  }, [path, smartPairs])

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
    if (editor.current) updateEvidence(editor.current, evidenceLine)
  }, [evidenceLine])

  const locationsEnabled = !!onLocationChange
  useLayoutEffect(() => {
    if (locationsEnabled) location.current?.(availability(editor.current!.state))
  }, [locationsEnabled])

  const anchorsEnabled = !!onAnchorChange
  useLayoutEffect(() => {
    if (!anchorsEnabled) return
    anchors.refresh(editor.current!.state)
    return anchors.cancel
  }, [anchorsEnabled, anchors])

  const contextEnabled = !!onContextChange
  useLayoutEffect(() => {
    if (!contextEnabled) return
    if (contextSupported) context.refresh(editor.current!.state)
    else report.current?.(null)
    return context.cancel
  }, [contextEnabled, contextSupported, context])

  useLayoutEffect(() => {
    if (!supported) return
    summaries.update(contextEnabled && !fileSummaries ? inlineSummary : undefined)
    if (!contextEnabled) summaries.track(null)
  }, [supported, contextEnabled, inlineSummary, fileSummaries, summaries])

  const trailEnabled = !!onSymbolTrailChange
  useLayoutEffect(() => {
    if (!trailEnabled) return
    if (supported) breadcrumbs.refresh(editor.current!.state)
    else trail.current?.([])
    return breadcrumbs.cancel
  }, [trailEnabled, supported, breadcrumbs])

  useLayoutEffect(() => {
    digest.configure(onBlockDigest, supported ? fileSummaries : undefined, fileTradeoffHints)
  }, [digest, onBlockDigest, supported, fileSummaries, fileTradeoffHints])
  useLayoutEffect(() => digest.cancel, [digest])

  const issuesEnabled = !!onSyntaxIssues
  useLayoutEffect(() => {
    if (issuesEnabled) issueList.current?.(syntaxIssues(editor.current!.state, supported))
  }, [issuesEnabled, supported])

  const outlineEnabled = !!onOutlineChange
  useLayoutEffect(() => {
    if (!outlineEnabled) return
    if (supported) updates.refresh(editor.current!.state)
    else publish.current?.([])
    return updates.cancel
  }, [outlineEnabled, supported, updates])

  return { editor, host, edits, collapsed, review, supported, positions, refreshHistory, observe: digest.observe }
}
