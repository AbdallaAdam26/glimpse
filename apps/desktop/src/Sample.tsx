import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import text from '../../../tests/fixtures/reader/session.ts?raw'
import Editor from './editor/Editor'
import { workspaceSymbols } from './editor/workspaceSymbols'
import { ContextPanel } from './ContextPanel'
import { diagramViews } from './context/flow/diagramViews'
import { useEvidenceLine } from './context/useEvidenceLine'
import { showDeclaration } from './navigation/useBlockCommandCheck'
import { useReaderNavigation } from './navigation/useReaderNavigation'
import { useSymbolTrail } from './navigation/useSymbolTrail'
import { isFileShortcut } from './shortcuts'
import { useBlockContext } from './useBlockContext'
import { ReaderPreferences, type useReaderSettings } from './useReaderSettings'
import './workspace.css'

const path = 'session.ts'
const start = workspaceSymbols(path, text, 'validateSession', 'callable', false, true)?.matches[0]
const initialPosition = start && { line: start.line, column: start.column, level: 3 as const }

type Props = { reader: ReturnType<typeof useReaderSettings>; close: () => void }

export default function Sample({ reader, close }: Props) {
  const [settings, save] = useState(reader.settings)
  const [panel, setPanel] = useState<'context' | 'diagram' | 'expanded'>()
  const [jumpTo, setJump] = useState<{ line: number; offset?: number; requestId: number }>()
  const root = useRef<HTMLDivElement>(null)
  const navigation = useReaderNavigation(path, !!panel)
  const trail = useSymbolTrail(false, false, undefined, undefined, !!panel)
  const context = useBlockContext(!!panel, jump)
  const views = context.block && panel ? diagramViews(path, context.block, false) : undefined
  const enlarged = !!views && panel === 'expanded'
  const evidence = useEvidenceLine(!enlarged ? context.block : null, path, text)

  useLayoutEffect(() => {
    if (!panel) root.current?.querySelector<HTMLElement>('[data-level="1"][aria-pressed=true], #primary-source .cm-content')?.focus()
  }, [panel])

  function jump(line: number, offset?: number) {
    setJump(last => ({ line, offset, requestId: (last?.requestId ?? 0) + 1 }))
    if (enlarged) setPanel('diagram')
  }

  function toggle() {
    context.reset()
    setPanel(panel ? undefined : 'context')
  }

  function historyKeys(event: KeyboardEvent) {
    if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        event.defaultPrevented || event.nativeEvent.isComposing) return
    if (event.target instanceof Element && event.target.closest('input, textarea, select, dialog')) return
    const { canBack, canForward, editor } = navigation.actions
    const back = event.key === 'ArrowLeft' && canBack
    if (!back && !(event.key === 'ArrowRight' && canForward)) return
    event.preventDefault()
    event.stopPropagation()
    if (!event.repeat) editor(back ? 'back' : 'forward')
  }

  function keys(event: KeyboardEvent) {
    if (event.defaultPrevented || event.nativeEvent.isComposing) return
    if (event.metaKey || event.ctrlKey) {
      if (isFileShortcut(event.key, event.shiftKey)) event.preventDefault()
      return
    }
    if (event.target instanceof Element && event.target.closest('dialog')) return
    if (event.repeat && (event.key === 'F8' || event.key === 'Escape')) return
    if (event.key === 'F8') {
      event.preventDefault()
      if (!panel) toggle()
      else root.current?.querySelector<HTMLElement>('#context [aria-label="Close context"]')?.focus()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      if (panel) toggle()
      else close()
    }
  }

  return <ReaderPreferences value={{ ...reader, localOnly: true, settings, save }}>
    <div className="sample-reader" ref={root} onKeyDownCapture={historyKeys} onKeyDown={keys}>
      <header className="filebar sample-bar">
        <strong>Sample · Read-only</strong>
        <button className="action" aria-controls="context" aria-expanded={!!panel} aria-keyshortcuts="F8"
          onClick={toggle}>Context <kbd>F8</kbd></button>
        <button className="action" onClick={close}>Close sample</button>
      </header>
      <main className="workspace">
        <div className="source-pane" id="primary-source" inert={enlarged}>
          <Editor path={path} initialText={text} readOnly onChange={() => {}} initialLevel={3} initialPosition={initialPosition}
            {...navigation.props} {...trail.props} jumpTo={jumpTo} onContextChange={context.onContextChange}
            readingKeys={settings.readingKeys} display={settings.display} previewLines={settings.previewLines}
            focusDimming={settings.focusDimming} blockTreatment={settings.blockTreatment} evidenceLine={evidence.line}
            fileTradeoffHints={settings.tradeoffHints}
            fileSummaries={(line, offset, hint) => {
              context.openFileSummary(line, offset, hint)
              setPanel('context')
            }} />
        </div>
        {panel ? <ContextPanel path={path} original={text} text={text} block={context.block} evidence={evidence.handlers}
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
    </div>
  </ReaderPreferences>
}
