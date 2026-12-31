import { dragRegion } from './macWindow'
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import original from '../../../tests/fixtures/reader/session.ts?raw'
import Editor from './editor/Editor'
import { workspaceSymbols } from './editor/workspaceSymbols'
import { ContextPanel } from './ContextPanel'
import { diagramViews } from './context/flow/diagramViews'
import { useEvidenceLine } from './context/useEvidenceLine'
import { showDeclaration } from './navigation/useBlockCommandCheck'
import { FileIcon } from './navigation/FileIcon'
import { useBlockPicker } from './navigation/useBlockPicker'
import { useReaderNavigation } from './navigation/useReaderNavigation'
import { useSymbolTrail } from './navigation/useSymbolTrail'
import { sampleInput } from './sampleInput'
import { useBlockContext } from './useBlockContext'
import { ReaderPreferences, type useReaderSettings } from './useReaderSettings'
import './workspace.css'
import './editor/sample.css'

const path = 'session.ts'
const start = workspaceSymbols(path, original, 'validateSession', 'callable', false, true)?.matches[0]
const initialPosition = start && { line: start.line, column: start.column, level: 3 as const }

type Props = {
  reader: ReturnType<typeof useReaderSettings>
  close: () => void
  setSampleDirty: (dirty: boolean) => void
  confirmDiscard: (action: string) => Promise<boolean>
}

export default function Sample(props: Props) {
  const [session, restart] = useState(0)
  return <SampleReader key={session} {...props} reset={() => restart(session + 1)} />
}

function SampleReader({ reader, close, reset, confirmDiscard, setSampleDirty }: Props & { reset: () => void }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(original)
  const [settings, save] = useState(reader.settings)
  const [panel, setPanel] = useState<'context' | 'diagram' | 'expanded'>()
  const [jumpTo, setJump] = useState<{ line: number; offset?: number; requestId: number }>()
  const root = useRef<HTMLDivElement>(null)
  const navigation = useReaderNavigation(path, !!panel)
  const trail = useSymbolTrail(false, false, undefined, undefined, !!panel)
  const context = useBlockContext(!!panel, jump, navigation.travels)
  const blocks = useBlockPicker(jump, root, panel ? context.follow : undefined, () => setPanel('context'))
  const views = context.block && panel ? diagramViews(path, context.block, false) : undefined
  const enlarged = !!views && panel === 'expanded'
  const evidence = useEvidenceLine(!enlarged ? context.block : null, path, text)

  useLayoutEffect(() => {
    if (!panel) root.current?.querySelector<HTMLElement>('[data-level="1"][aria-pressed=true], #primary-source .cm-content')?.focus()
  }, [panel])

  useLayoutEffect(() => {
    if (editing) root.current?.querySelector<HTMLElement>('#primary-source .cm-content')?.focus()
  }, [editing])

  function change(next: string) {
    blocks.close()
    context.invalidate()
    setText(next)
    setSampleDirty(next !== original)
  }

  async function leave(action: 'reset' | 'close') {
    if (!await confirmDiscard(action === 'reset' ? 'Discard and reset' : 'Discard and close')) return
    setSampleDirty(false)
    if (action === 'reset') reset()
    else close()
  }

  function jump(line: number, offset?: number) {
    setJump(last => ({ line, offset, requestId: (last?.requestId ?? 0) + 1 }))
    if (enlarged) setPanel('diagram')
  }

  function toggle() {
    context.reset()
    setPanel(panel ? undefined : 'context')
  }

  function keys(event: KeyboardEvent) {
    if (event.defaultPrevented || event.nativeEvent.isComposing) return
    if (event.metaKey || event.ctrlKey) return
    if (event.target instanceof Element && event.target.closest('dialog')) return
    if (event.repeat && (event.key === 'F8' || event.key === 'Escape')) return
    if (event.key === 'F8') {
      event.preventDefault()
      if (!panel) toggle()
      else root.current?.querySelector<HTMLElement>('#context [aria-label="Close context"]')?.focus()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      if (panel) toggle()
      else void leave('close')
    }
  }

  return <ReaderPreferences value={{ ...reader, sample: true, localOnly: true, settings, save }}>
    <div className="sample-reader" ref={root} {...sampleInput(navigation.actions)} onKeyDown={keys}>
      <header data-tauri-drag-region={dragRegion} className="filebar sample-bar">
        <div className="sample-identity">
          <FileIcon name={editing ? 'edit' : 'book'} />
          <b>{path}</b>
          <strong role="status">{editing ? (text === original ? 'Temporary copy' : 'Temporary · Unsaved') : 'Sample · Read-only'}</strong>
        </div>
        {editing ? <button className="action" onClick={() => leave('reset')}>Reset</button>
          : <button className="action" title="Edit a temporary copy without saving" onClick={() => {
            setEditing(true)
            if (enlarged) setPanel('diagram')
            navigation.actions.editor('source')
          }}><FileIcon name="edit" />Edit copy</button>}
        <button className="action" aria-controls="context" aria-expanded={!!panel} aria-keyshortcuts="F8"
          onClick={toggle}>Explain <kbd>F8</kbd></button>
        <button className="action" aria-label="Close sample" title="Close sample" onClick={() => leave('close')}><FileIcon name="close" /><span>Close sample</span></button>
      </header>
      <main className="workspace">
        <div className="source-pane" id="primary-source" inert={enlarged}>
          <Editor path={path} initialText={original} readOnly={!editing} onChange={change} initialLevel={3} initialPosition={initialPosition}
            {...navigation.props} {...trail.props} jumpTo={jumpTo} onContextChange={context.onContextChange} onBlockDigest={blocks.onBlockDigest}
            readingKeys={settings.readingKeys} display={settings.display} previewLines={settings.previewLines}
            focusDimming={settings.focusDimming} blockTreatment={settings.blockTreatment} evidenceLine={evidence.line}
            fileTradeoffHints={settings.tradeoffHints}
            fileSummaries={(line, offset, hint) => {
              context.openFileSummary(line, offset, hint)
              setPanel('context')
            }} />
        </div>
        {panel ? <ContextPanel path={path} original={original} text={text} block={context.block} evidence={evidence.handlers}
          browseBlocks={blocks.browseFromContext} expandStrengths={context.expandStrengths}
          walkthrough={{ id: 0 }} expandTradeoffs={context.expandTradeoffs} navigationId={navigation.travels + (jumpTo?.requestId ?? 0)}
          steps={{ items: navigation.items, position: trail.position, move: action => {
            context.reset()
            navigation.actions.editor(action)
          } }}
          views={views} diagram={panel !== 'context'} enlarged={enlarged} toggleSize={() => setPanel(enlarged ? 'diagram' : 'expanded')}
          toggleDiagram={() => setPanel(panel === 'context' ? 'diagram' : 'context')} close={toggle}
          showDeclaration={block => showDeclaration(root.current, path, block, navigation.actions.editor, jump)}
          jump={context.evidence} follow={context.follow} back={context.back} /> : <aside id="context" hidden />}
      </main>
      {blocks.picker}
    </div>
  </ReaderPreferences>
}
