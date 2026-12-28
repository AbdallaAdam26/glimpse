import { lazy, Suspense, useCallback, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useNoteCaret } from './notes/useNoteCaret'
import type { NoteStatus } from './notes/model'
import { useNotes } from './notes/useNotes'
import type { ReaderDisplay } from './editor/readerDisplay'
import Editor from './editor/Editor'
import { sourceExtension } from './editor/modulePaths'
import type { Level } from './editor/reading'
import { SymbolPicker } from './navigation/SymbolPicker'
import { useReaderNavigation } from './navigation/useReaderNavigation'
import { BlockSummary } from './context/BlockSummary'
import { ContextPanel } from './ContextPanel'
import { useBlockContext } from './useBlockContext'
import type { SearchHit, WorkspaceFile } from './search/search'
import { FileBar } from './navigation/FileBar'
import type { Panel, WorkspaceActions } from './navigation/commands'
import { useSessionHistory } from './history/useSessionHistory'
import { History } from './History'
import { Outline } from './Outline'
import './workspace.css'

const Notes = lazy(() => import('./notes/Notes'))
const narrow = () => matchMedia('(max-width: 760px)').matches

function focusEditor(workspace: HTMLElement | null) {
  const outline = workspace?.querySelector<HTMLElement>('[data-level="1"][aria-pressed="true"]')
  const target = outline ?? workspace?.querySelector<HTMLElement>('.cm-content')
  target?.focus()
}

type Props = {
  workspaceFile?: WorkspaceFile
  searchHit?: SearchHit
  path: string
  initialText: string
  text: string
  readOnly: boolean
  dirty: boolean
  onNoteStatus: (status: NoteStatus) => void
  defaultLevel: Level
  blockSummaries: boolean
  display: ReaderDisplay
  onChange: (text: string) => void
  busy: 'Opening' | 'Saving' | 'Copying' | null
  actions: (workspace: WorkspaceActions) => ReactNode
}

export default function Workspace({ readOnly, workspaceFile, searchHit, path, initialText, text, dirty, onNoteStatus, defaultLevel, display, blockSummaries, onChange, busy, actions }: Props) {
  const [initialLevel] = useState(defaultLevel)
  const [panel, setPanel] = useState<Panel | null>(null)
  const expanded = panel === 'outline'
  const inspecting = panel === 'context'
  const annotating = panel === 'notes'
  const notes = useNotes(path, annotating, onNoteStatus)
  const anchor = useNoteCaret(annotating, text, onChange)
  const workspace = useRef<HTMLElement | null>(null)
  const mount = useCallback((node: HTMLElement | null) => {
    workspace.current = node
    focusEditor(node)
  }, [])
  const [jumpTo, setJump] = useState<{ line: number; requestId: number }>()
  const history = useSessionHistory(readOnly, () => focusEditor(workspace.current))
  const reader = useReaderNavigation(path, expanded)
  const [miss, setMiss] = useState<{ requestId: number; error: string }>()

  function onSearchHitResult(requestId: number, error?: string) {
    if (requestId !== searchHit?.requestId) return
    setMiss(error ? { requestId, error } : undefined)
    if (!error && (expanded || annotating) && narrow()) setPanel(null)
  }

  function jump(line: number) {
    setJump(last => ({ line, requestId: (last?.requestId ?? 0) + 1 }))
    if ((expanded || annotating) && narrow()) setPanel(null)
  }

  const supportsContext = sourceExtension.test(path)
  const summarize = blockSummaries && supportsContext
  const context = useBlockContext(supportsContext && (inspecting || blockSummaries), jump)

  function change(value: string) {
    reader.invalidate()
    context.invalidate()
    if (annotating) anchor.change(value)
    else onChange(value)
  }

  function toggle(next: Panel) {
    context.clearBack()
    setPanel(panel === next ? null : next)
    if (panel === next) focusEditor(workspace.current)
  }

  function panelKey(event: KeyboardEvent<HTMLElement>) {
    if (!['F8', 'F9'].includes(event.key) || event.nativeEvent.isComposing) return
    if (document.querySelector('dialog[open]')) return
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    if (event.repeat) return
    const target = event.key === 'F9' ? 'notes' : 'context'
    if (panel !== target) toggle(target)
    else workspace.current?.querySelector<HTMLButtonElement>('#' + target + ' button:enabled')?.focus()
  }

  return <>
    <FileBar path={path} panel={panel} panelKey={panelKey} toggle={toggle} actions={actions}
      busy={!!busy} noteStatus={notes.status} history={history.show}
      {...reader.actions} />
    <main ref={mount} className="workspace" inert={busy === 'Opening'}
      onKeyDown={panelKey}>
      <Outline items={reader.items ?? []} expanded={expanded} jump={jump} />
      <div className="source-pane">
        <Editor readOnly={readOnly} {...reader.props} {...history.editor} initialText={initialText} path={path} onChange={change}
          searchHit={searchHit} onSearchHitResult={onSearchHitResult}
          onAnchorChange={anchor.onAnchorChange}
          onContextChange={context.onContextChange}
          initialLevel={initialLevel} display={display} jumpTo={jumpTo} />
        {summarize && !inspecting && <BlockSummary summary={context.block?.summary} open={() => toggle('context')} />}
      </div>
      {inspecting ? <ContextPanel workspaceFile={workspaceFile} dirty={dirty} path={path} text={text} block={context.block}
        navigationId={reader.travels + (searchHit?.requestId ?? 0) + (jumpTo?.requestId ?? 0)} close={() => toggle('context')}
        jump={context.evidence} follow={context.follow} back={context.back} /> : <aside id="context" hidden />}
      {annotating ? <Suspense fallback={<span role="status">Loading notes…</span>}>
        <Notes store={notes} caret={anchor.caret} text={text} jump={jump} close={() => toggle('notes')} />
      </Suspense> : <aside id="notes" hidden />}
    </main>
    {miss && miss.requestId === searchHit?.requestId && <div className="notice" role="alert">
      <span>{miss.error}</span>
      <button className="action" onClick={() => setMiss(undefined)}>Dismiss</button>
    </div>}
    {reader.picking && <SymbolPicker items={reader.items} jump={jump} close={reader.close} />}
    {history.open && <History path={path} buffer={text} dirty={dirty} controls={history.dialog} />}
  </>
}
