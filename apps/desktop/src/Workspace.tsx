import { lazy, Suspense, useState, type ReactNode } from 'react'
import type { Level } from './editor/reading'
import type { OutlineItem } from './editor/outline'
import { History } from './History'
import { Outline } from './Outline'
import './workspace.css'

const Editor = lazy(() => import('./editor/Editor'))
const narrow = () => matchMedia('(max-width: 680px)').matches

function focusEditor(workspace: HTMLElement | null) {
  const outline = workspace?.querySelector<HTMLElement>('[data-level="1"][aria-pressed="true"]')
  const target = outline ?? workspace?.querySelector<HTMLElement>('[contenteditable="true"]')
  target?.focus()
}

type Props = {
  path: string
  initialText: string
  defaultLevel: Level
  onChange: (text: string) => void
  busy: 'Opening' | 'Saving' | null
  actions: ReactNode
}

export function Workspace({ path, initialText, defaultLevel, onChange, busy, actions }: Props) {
  const [initialLevel] = useState(defaultLevel)
  const [items, setItems] = useState<OutlineItem[]>([])
  const [expanded, setExpanded] = useState(false)
  const [jumpTo, setJump] = useState<{ line: number; requestId: number }>()
  const [history, setHistory] = useState(false)
  const name = path.split(/[\\/]/).pop() ?? path

  function jump(line: number) {
    setJump(last => ({ line, requestId: (last?.requestId ?? 0) + 1 }))
    if (narrow()) setExpanded(false)
  }

  return <>
    <header className="filebar">
      <div className="filepath" title={path}>
        <span dir="rtl"><bdi>{path.slice(0, -name.length)}</bdi></span>
        <strong>{name}</strong>
      </div>
      <button className="action" aria-controls="outline" aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>Outline</button>
      <button className="action" disabled={!!busy} aria-haspopup="dialog"
        onClick={() => setHistory(true)}>History</button>
      {actions}
    </header>
    <Suspense fallback={<span role="status">Loading editor…</span>}>
      <main ref={focusEditor} className="workspace" inert={busy === 'Opening'}>
        <Outline items={items} expanded={expanded} jump={jump} />
        <Editor initialText={initialText} path={path} onChange={onChange}
          initialLevel={initialLevel} onOutlineChange={expanded ? setItems : undefined} jumpTo={jumpTo} />
      </main>
    </Suspense>
    {history && <History path={path} close={() => setHistory(false)} />}
  </>
}
