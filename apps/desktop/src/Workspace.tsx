import { lazy, Suspense, useCallback, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useNoteCaret } from './notes/useNoteCaret'
import type { NoteStatus } from './notes/model'
import { useNotes } from './notes/useNotes'
import type { Level } from './editor/reading'
import type { OutlineItem } from './editor/outline'
import { ContextPanel } from './ContextPanel'
import { useBlockContext } from './useBlockContext'
import { History } from './History'
import { Outline } from './Outline'
import './workspace.css'

const Editor = lazy(() => import('./editor/Editor'))
const Notes = lazy(() => import('./notes/Notes'))
type Panel = 'outline' | 'context' | 'notes'
const narrow = () => matchMedia('(max-width: 760px)').matches

function focusEditor(workspace: HTMLElement | null) {
  const outline = workspace?.querySelector<HTMLElement>('[data-level="1"][aria-pressed="true"]')
  const target = outline ?? workspace?.querySelector<HTMLElement>('[contenteditable="true"]')
  target?.focus()
}

type Props = {
  workspaceId?: string
  path: string
  initialText: string
  text: string
  onNoteStatus: (status: NoteStatus) => void
  defaultLevel: Level
  onChange: (text: string) => void
  busy: 'Opening' | 'Saving' | null
  actions: ReactNode
}

export function Workspace({ workspaceId, path, initialText, text, onNoteStatus, defaultLevel, onChange, busy, actions }: Props) {
  const [initialLevel] = useState(defaultLevel)
  const [items, setItems] = useState<OutlineItem[]>([])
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
  const [history, setHistory] = useState(false)
  const name = path.split(/[\\/]/).pop() ?? path

  function jump(line: number) {
    setJump(last => ({ line, requestId: (last?.requestId ?? 0) + 1 }))
    if ((expanded || annotating) && narrow()) setPanel(null)
  }

  const context = useBlockContext(onChange, jump)

  function toggle(next: Panel) {
    context.reset()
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
    <header className="filebar" onKeyDown={panelKey}>
      <div className="filepath" title={path}>
        <span dir="rtl"><bdi>{path.slice(0, -name.length)}</bdi></span>
        <strong>{name}</strong>
      </div>
      <button className="action" aria-controls="outline" aria-expanded={expanded}
        onClick={() => toggle('outline')}>Outline</button>
      <button className="action" aria-controls="context" aria-expanded={inspecting}
        aria-keyshortcuts="F8" title="Block context (F8)" onClick={() => toggle('context')}>Context</button>
      <button className="action notes-toggle" aria-controls="notes" aria-expanded={annotating}
        aria-keyshortcuts="F9" title="Local notes (F9)" data-status={notes.status}
        onClick={() => toggle('notes')}>Notes</button>
      <button className="action" disabled={!!busy} aria-haspopup="dialog"
        onClick={() => setHistory(true)}>History</button>
      {actions}
    </header>
    <Suspense fallback={<span role="status">Loading editor…</span>}>
      <main ref={mount} className="workspace" inert={busy === 'Opening'}
        onKeyDown={panelKey}>
        <Outline items={items} expanded={expanded} jump={jump} />
        <Editor initialText={initialText} path={path} onChange={inspecting ? context.change : annotating ? anchor.change : onChange}
          onAnchorChange={anchor.onAnchorChange}
          onContextChange={inspecting ? context.setBlock : undefined}
          initialLevel={initialLevel} onOutlineChange={expanded ? setItems : undefined} jumpTo={jumpTo} />
        {inspecting ? <ContextPanel workspaceId={workspaceId} path={path} block={context.block} close={() => toggle('context')}
          jump={context.evidence} follow={context.follow} back={context.back} /> : <aside id="context" hidden />}
        {annotating ? <Suspense fallback={<span role="status">Loading notes…</span>}>
          <Notes store={notes} caret={anchor.caret} text={text} jump={jump} close={() => toggle('notes')} />
        </Suspense> : <aside id="notes" hidden />}
      </main>
    </Suspense>
    {history && <History path={path} close={() => setHistory(false)} />}
  </>
}
