import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, codeFolding, ensureSyntaxTree, foldGutter, foldKeymap, indentOnInput } from '@codemirror/language'
import { highlightSelectionMatches, openSearchPanel, searchKeymap } from '@codemirror/search'
import { Annotation, Compartment, EditorSelection, EditorState, StateEffect, type Extension } from '@codemirror/state'
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, highlightSpecialChars, keymap, lineNumbers } from '@codemirror/view'
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react'
import type { BlockContext } from '../editor/blockContext'
import { contextUpdates } from '../editor/contextUpdates'
import { lineEndings, revisionEndings, serialize } from '../editor/endings'
import { supportsContext } from '../editor/languages'
import type { Found } from '../editor/definition'
import { outline, type OutlineItem } from '../editor/outline'
import type { Suggestion } from '../editor/suggestions'
import { Menu } from '../shell/Menu'
import { difference, type Diagnostic } from '../tools/protocol'
import { assistance, fixesAt, showProblems, startRename, type Fix } from './assist'
import { authors, changeMarks, isReviewing, review, setAuthors, setOriginal, type Author } from './changes'
import { completion } from './complete'
import { find } from './FindPanel'
import { evidence, explained, showExplained, showLines, showThings, things, type Lines, type Thing } from './highlight'
import { goToLine, openGoToLine } from './GoToLine'
import { indentation } from './indent'
import { codeLanguage, laterLanguage } from './languages'
import { links, type Hint, type Name } from './links'
import { overview } from './overview'
import { toPosition, wordAt, type Assist } from './positions'
import { sticky } from './sticky'
import { places, problemKeys, problems } from './typing'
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
  /** Changes the text as one step that can be undone. */
  rename: () => void
  fixes: () => void
  /** Finds every use of the name at the caret. */
  uses: () => void
  follow: () => void
  review: (on?: boolean) => void
  run: (command: (view: EditorView) => boolean) => void
}

/** How the editor was left, so a tab comes back exactly as it was. */
export type Kept = { state: EditorState; scroll: StateEffect<unknown>; target?: { line: number; column?: number }; text: string }

type Props = {
  path: string
  initialText: string
  kept: { current?: Kept; live?: (text: string) => string }
  wrap: boolean
  locked: boolean
  target?: { line: number; column?: number }
  onChange: (text: string) => void
  onFocus: (focus: Focus) => void
  onBlock: (block: BlockContext | null) => void
  onOutline: (items: OutlineItem[]) => void
  onFollow: (name: Name) => void
  onPeek: (found: Found) => Promise<Hint | null>
  onNames: (specifier: string) => Promise<Suggestion[]>
  /** Text of the other open files, for words to finish with. */
  others: () => string[]
  /** The language tool for this file, once it is ready. */
  assist?: Assist
  found?: readonly Diagnostic[]
  /** How the file was in the last commit. */
  original?: string | null
  authors?: readonly Author[]
  map: boolean
  /** Whether this is the side being worked in. */
  active: boolean
  onActivate: () => void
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
const mapping = new Compartment()
const reading = new Compartment()
const coloring = new Compartment()
const noProblems: readonly Diagnostic[] = []

/** Changes the text of an editor that isn't on screen. Undo takes it back once the tab is open again. */
export function replaceText(state: EditorState, text: string) {
  const next = replacing(state, text).state
  return { state: next, text: serialize(next) }
}

function replacing(state: EditorState, text: string) {
  const change = difference(serialize(state), text)
  // Positions count a line ending once, however many characters it has on disk.
  const count = (part: string) => part.replace(/\r\n/g, '\n').length
  const from = count(serialize(state).slice(0, change.from))
  return state.update({
    changes: { from, to: from + count(serialize(state).slice(change.from, change.to)), insert: change.text }, effects: revisionEndings(text), annotations: replaced.of(true), userEvent: 'input.replace',
  })
}
const replaced = Annotation.define<boolean>()
const fileLimit = 400_000

export default function CodeView(props: Props) {
  const { path, initialText, kept, wrap, locked, target, assist, original, map, active, ref } = props
  const found = props.found ?? noProblems
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  const notify = useRef(props)
  const report = useRef(() => {})
  const [menu, setMenu] = useState<{ x: number; y: number; fixes: Fix[] }>()

  useLayoutEffect(() => { notify.current = props })

  useLayoutEffect(() => {
    const assisting = () => notify.current.assist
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

    const before = kept.current
    const extensions = [
      lineEndings(before?.text ?? initialText), history(), lineNumbers(), foldGutter({ markerDOM: foldMarker }), codeFolding(),
      highlightActiveLine(), highlightActiveLineGutter(), highlightSpecialChars(), indentation(initialText), closeBrackets(),
      drawSelection(), indentOnInput(), bracketMatching(), highlightSelectionMatches(), places, find, goToLine,
      coloring.of(codeLanguage(path)), appearance, changeMarks, authors, sticky, mapping.of(map ? overview : []), assistance(assisting), problemKeys, evidence, explained, things, wrapping.of(wrap ? EditorView.lineWrapping : []), locking.of([]),
      keymap.of([...closeBracketsKeymap, ...foldKeymap, { key: 'Mod-Alt-g', run: openGoToLine }, ...searchKeymap, ...historyKeymap, ...defaultKeymap, indentWithTab]),
      EditorView.contentAttributes.of({ 'aria-label': path.split(/[\\/]/).pop() ?? path, spellcheck: 'false' }),
      links(path, assisting, name => notify.current.onFollow(name), found => notify.current.onPeek(found)),
      completion(path, analyzed, assisting, specifier => notify.current.onNames(specifier), () => notify.current.others()),
      reading.of(analyzed && !assist ? problems(path, initialText) : []),
      keymap.of([{ key: 'Mod-.', run: () => { void openFixes(); return true } }]),
      EditorView.domEventHandlers({ focus: () => { notify.current.onActivate() } }),
      EditorView.updateListener.of(update => {
        if (update.docChanged) {
          context.changed()
          outdated = true
          notify.current.onChange(serialize(update.state))
        }
        if (update.docChanged || update.selectionSet) analyze(update.state)
      }),
    ]
    // Reconfiguring keeps the history, folds and caret, and points everything else at this editor.
    const state = before ? before.state.update({ effects: [
      StateEffect.reconfigure.of(extensions),
      // These parts would otherwise stay as they were, even for a file that is now in another language.
      coloring.reconfigure(codeLanguage(path)), mapping.reconfigure(map ? overview : []), reading.reconfigure(analyzed && !assist ? problems(path, initialText) : []),
    ] }).state
      : EditorState.create({ doc: initialText, extensions })
    const editor = new EditorView({ state, parent: host.current!, scrollTo: before?.scroll as StateEffect<never> | undefined })
    view.current = editor
    report.current = () => { outdated = true; context.changed(); analyze(editor.state) }
    if (notify.current.active) editor.focus()
    analyze(editor.state)
    kept.live = text => {
      editor.dispatch(replacing(editor.state, text))
      return serialize(editor.state)
    }
    let gone = false
    void laterLanguage(path).then((later: Extension) => {
      if (!gone && (!Array.isArray(later) || later.length)) editor.dispatch({ effects: coloring.reconfigure(later) })
    })
    return () => {
      gone = true
      kept.live = undefined
      clearTimeout(pending)
      context.cancel()
      kept.current = { text: serialize(editor.state), state: editor.state, scroll: editor.scrollSnapshot(), target: notify.current.target }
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

  useLayoutEffect(() => {
    view.current?.dispatch({ effects: mapping.reconfigure(map ? overview : []) })
  }, [map])

  const first = useRef(true)
  useEffect(() => {
    // The panel follows whichever side is being worked in.
    if (active && !first.current) {
      report.current()
      if (!view.current?.hasFocus) view.current?.focus()
    }
    if (!active) view.current?.dispatch({ effects: [showLines.of(null), showExplained.of(null), showThings.of([])] })
    first.current = false
  }, [active])

  const ready = !!assist
  useEffect(() => {
    const analyzed = supportsContext(path) && initialText.length <= fileLimit
    view.current?.dispatch({ effects: reading.reconfigure(ready || !analyzed ? [] : problems(path, initialText)) })
  }, [ready])

  useEffect(() => {
    if (view.current && assist) showProblems(view.current, assist, found)
  }, [found, ready])

  useEffect(() => {
    const editor = view.current
    if (!editor) return
    // A comparison keeps the version it began with, so it starts again with the new one.
    const comparing = isReviewing(editor.state)
    if (comparing) review(editor, false)
    editor.dispatch({ effects: setOriginal.of(original ?? null) })
    if (comparing && original) review(editor, true)
  }, [original])

  useEffect(() => {
    view.current?.dispatch({ effects: setAuthors.of(props.authors ?? []) })
  }, [props.authors])

  /** Offers what can be done about the code at the caret. */
  async function openFixes() {
    const editor = view.current
    const { assist, found = noProblems } = notify.current
    if (!editor || !assist) return
    try {
      const fixes = await fixesAt(editor, assist, found)
      if (!fixes.length) return assist.tell('There is nothing to fix or change here.')
      const at = editor.coordsAtPos(editor.state.selection.main.head)
      setMenu({ x: at?.left ?? 200, y: (at?.bottom ?? 200) + 4, fixes })
    } catch (reason) {
      assist.tell((reason as Error).message)
    }
  }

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
    rename() { if (view.current) void startRename(view.current, notify.current.assist) },
    fixes() { void openFixes() },
    uses() {
      const state = view.current?.state
      const word = state && wordAt(state, state.selection.main.head)
      if (word) notify.current.assist?.uses(toPosition(state.doc, word.from), state.sliceDoc(word.from, word.to))
    },
    follow() {
      const editor = view.current
      if (editor) editor.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'F12', code: 'F12', keyCode: 123, bubbles: true }))
    },
    review(on) { if (view.current) review(view.current, on) },
    run(command) {
      if (!view.current) return
      view.current.focus()
      command(view.current)
    },
  }
  useImperativeHandle(ref, () => handle, [])

  useEffect(() => {
    // A tab coming back stays where it was, unless it was asked to go somewhere new.
    if (target && target !== kept.current?.target) handle.reveal(target.line, target.column)
  }, [target])

  return <div className="code" data-map={map || undefined}>
    <div className="code-host" ref={host} />
    {menu && <Menu label="Fixes and changes" at={menu} onClose={() => setMenu(undefined)}
      items={menu.fixes.map(fix => ({ label: fix.title, run: () => void fix.run().catch(reason => notify.current.assist?.tell((reason as Error).message)) }))} />}
  </div>
}
