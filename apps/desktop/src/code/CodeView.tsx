import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, codeFolding, ensureSyntaxTree, foldGutter, foldKeymap, indentOnInput } from '@codemirror/language'
import { highlightSelectionMatches, openSearchPanel, searchKeymap } from '@codemirror/search'
import { Compartment, EditorSelection, EditorState, StateEffect } from '@codemirror/state'
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers } from '@codemirror/view'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, type Ref } from 'react'
import type { BlockContext } from '../editor/blockContext'
import { contextUpdates } from '../editor/contextUpdates'
import { lineEndings, serialize } from '../editor/endings'
import { supportsContext } from '../editor/languages'
import type { Found } from '../editor/definition'
import { outline, type OutlineItem } from '../editor/outline'
import type { Suggestion } from '../editor/suggestions'
import { find } from './FindPanel'
import { evidence, explained, showExplained, showLines, showThings, things, type Lines, type Thing } from './highlight'
import { goToLine, openGoToLine } from './GoToLine'
import { indentation } from './indent'
import { codeLanguage } from './languages'
import { links, type Hint } from './links'
import { places, problems, suggestions } from './typing'
import { appearance } from './theme'
import './code.css'

/** What the reader is pointing at: the caret line, or the lines they highlighted. */
export type Focus = { line: number; selection?: { from: number; to: number; text: string } }

export type CodeHandle = {
  reveal: (line: number, column?: number) => void
  show: (lines: Lines | null) => void
  explain: (lines: Lines | null) => void
  mark: (things: Thing[]) => void
  find: () => void
  goTo: () => void
  focus: () => void
  line: () => number
}

/** How the editor was left, so a tab comes back exactly as it was. */
export type Kept = { state: EditorState; scroll: StateEffect<unknown>; target?: { line: number; column?: number } }

type Props = {
  path: string
  initialText: string
  kept: { current?: Kept }
  wrap: boolean
  locked: boolean
  target?: { line: number; column?: number }
  onChange: (text: string) => void
  onFocus: (focus: Focus) => void
  onBlock: (block: BlockContext | null) => void
  onOutline: (items: OutlineItem[]) => void
  onFollow: (found: Found) => void
  onPeek: (found: Found) => Promise<Hint | null>
  onNames: (specifier: string) => Promise<Suggestion[]>
  ref: Ref<CodeHandle>
}

function readFocus(state: EditorState): Focus {
  const { main } = state.selection
  const line = state.doc.lineAt(main.head).number
  if (main.empty || !state.sliceDoc(main.from, main.to).trim()) return { line }
  const last = state.doc.lineAt(main.to)
  // A selection that ends at the start of a line does not include that line.
  const to = main.to === last.from && main.to > main.from ? last.number - 1 : last.number
  return { line, selection: { from: state.doc.lineAt(main.from).number, to, text: state.sliceDoc(main.from, main.to) } }
}

function foldMarker(open: boolean) {
  const marker = document.createElement('span')
  marker.className = open ? 'cm-fold' : 'cm-fold closed'
  marker.title = open ? 'Fold' : 'Unfold'
  return marker
}

const wrapping = new Compartment()
const locking = new Compartment()
const fileLimit = 400_000

export default function CodeView({ path, initialText, kept, wrap, locked, target, onChange, onFocus, onBlock, onOutline, onFollow, onPeek, onNames, ref }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  const notify = useRef({ onChange, onFocus, onBlock, onOutline, onFollow, onPeek, onNames, target })

  useLayoutEffect(() => { notify.current = { onChange, onFocus, onBlock, onOutline, onFollow, onPeek, onNames, target } })

  useLayoutEffect(() => {
    const analyzed = supportsContext(path) && initialText.length <= fileLimit
    const context = contextUpdates(path, block => notify.current.onBlock(block))
    let pending: ReturnType<typeof setTimeout> | undefined
    // Moving the caret restarts the timer, so an edit stays marked until its outline is published.
    let outdated = true

    function analyze(state: EditorState) {
      clearTimeout(pending)
      pending = setTimeout(() => {
        notify.current.onFocus(readFocus(state))
        if (!analyzed) return
        context.refresh(state)
        if (!outdated) return
        const tree = ensureSyntaxTree(state, state.doc.length, 30)
        if (!tree) return
        outdated = false
        notify.current.onOutline(outline(state.doc, tree))
      }, outdated ? 160 : 40)
    }

    const extensions = [
      lineEndings(initialText), history(), lineNumbers(), foldGutter({ markerDOM: foldMarker }), codeFolding(),
      highlightActiveLine(), highlightActiveLineGutter(), highlightSpecialChars(), indentation(initialText), closeBrackets(),
      drawSelection(), indentOnInput(), bracketMatching(), highlightSelectionMatches(), places, find, goToLine,
      codeLanguage(path), appearance, evidence, explained, things, wrapping.of(wrap ? EditorView.lineWrapping : []), locking.of([]),
      keymap.of([...closeBracketsKeymap, ...foldKeymap, { key: 'Mod-Alt-g', run: openGoToLine }, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
      EditorView.contentAttributes.of({ 'aria-label': path.split(/[\\/]/).pop() ?? path, spellcheck: 'false' }),
      ...supportsContext(path) ? [links(path, found => notify.current.onFollow(found), found => notify.current.onPeek(found))] : [],
      ...analyzed ? [suggestions(path, specifier => notify.current.onNames(specifier)), problems(path, initialText)] : [],
      EditorView.updateListener.of(update => {
        if (update.docChanged) {
          context.changed()
          outdated = true
          notify.current.onChange(serialize(update.state))
        }
        if (update.docChanged || update.selectionSet) analyze(update.state)
      }),
    ]
    const before = kept.current
    // Reconfiguring keeps the history, folds and caret, and points everything else at this editor.
    const state = before ? before.state.update({ effects: StateEffect.reconfigure.of(extensions) }).state
      : EditorState.create({ doc: initialText, extensions })
    const editor = new EditorView({ state, parent: host.current!, scrollTo: before?.scroll as StateEffect<never> | undefined })
    view.current = editor
    editor.focus()
    analyze(editor.state)
    return () => {
      clearTimeout(pending)
      context.cancel()
      kept.current = { state: editor.state, scroll: editor.scrollSnapshot(), target: notify.current.target }
      editor.destroy()
      view.current = null
    }
    // The editor is keyed by document, so path and initialText never change while mounted.
  }, [])

  useEffect(() => {
    view.current?.dispatch({ effects: wrapping.reconfigure(wrap ? EditorView.lineWrapping : []) })
  }, [wrap])

  useLayoutEffect(() => {
    view.current?.dispatch({ effects: locking.reconfigure(EditorState.readOnly.of(locked)) })
  }, [locked])

  const handle: CodeHandle = {
    reveal(number, column = 1) {
      const editor = view.current
      if (!editor) return
      const line = editor.state.doc.line(Math.min(editor.state.doc.lines, Math.max(1, number)))
      const at = Math.min(line.to, line.from + Math.max(0, column - 1))
      editor.dispatch({
        selection: EditorSelection.cursor(at),
        effects: [EditorView.scrollIntoView(at, { y: 'center' }), showLines.of(null)],
      })
      editor.focus()
    },
    show(lines) {
      view.current?.dispatch({ effects: showLines.of(lines) })
    },
    explain(lines) {
      view.current?.dispatch({ effects: showExplained.of(lines) })
    },
    mark(value) {
      view.current?.dispatch({ effects: showThings.of(value) })
    },
    find() { if (view.current) openSearchPanel(view.current) },
    goTo() { if (view.current) openGoToLine(view.current) },
    focus() { view.current?.focus() },
    line() {
      const state = view.current?.state
      return state ? state.doc.lineAt(state.selection.main.head).number : 1
    },
  }
  useImperativeHandle(ref, () => handle, [])

  useEffect(() => {
    // A tab coming back stays where it was, unless it was asked to go somewhere new.
    if (target && target !== kept.current?.target) handle.reveal(target.line, target.column)
  }, [target])

  return <div className="code" ref={host} />
}
