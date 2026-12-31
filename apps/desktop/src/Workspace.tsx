import type { RailTools } from './navigation/SidebarRail'
import { ProjectFiles, type Project } from './project/ProjectFiles'
import { useProjectPanel } from './project/useProjectPanel'
import { lazy, Suspense, useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { EditorView } from '@codemirror/view'
import { useNoteCaret } from './notes/useNoteCaret'
import type { NoteStatus } from './notes/model'
import { useNotes } from './notes/useNotes'
import { useReaderPreferences } from './useReaderSettings'
import Editor from './editor/Editor'
import type { BufferState } from './document'
import type { Level } from './editor/reading'
import type { FileSummaries } from './editor/fileSummaries'
import { sourceExtension } from './editor/modulePaths'
import { useJumpPicker } from './navigation/useJumpPicker'
import { useBookmarkPicker } from './navigation/useBookmarkPicker'
import { useBlockPicker } from './navigation/useBlockPicker'
import { useSyntaxPicker } from './navigation/useSyntaxPicker'
import { SymbolPicker } from './navigation/SymbolPicker'
import { useSymbolTrail } from './navigation/useSymbolTrail'
import { useReaderNavigation } from './navigation/useReaderNavigation'
import { useImportPeek } from './context/useImportPeek'
import { BlockSummary } from './context/BlockSummary'
import { showDeclaration, useBlockCommandCheck } from './navigation/useBlockCommandCheck'
import { tradeoffHint } from './editor/tradeoffHint'
import { ContextPanel } from './ContextPanel'
import { diagramViews } from './context/flow/diagramViews'
import { useWalkthroughCommand } from './context/useWalkthroughCommand'
import { useEvidenceLine } from './context/useEvidenceLine'
import { useBlockContext } from './useBlockContext'
import type { SearchHit, WorkspaceFile } from './search/search'
import { OpenReference, useReference } from './reference/ReferenceLink'
import { ReferenceSplit } from './reference/ReferenceSplit'
import { PinRow } from './pins/PinRow'
import type { WorkspacePins } from './pins/useWorkspacePins'
import { FileBar } from './navigation/FileBar'
import type { ReadingVisit } from './navigation/readingVisit'
import type { Panel, WorkspaceActions } from './navigation/commands'
import { useSessionHistory } from './history/useSessionHistory'
import { useRecoveryDraft } from './history/useRecoveryDraft'
import { History } from './History'
import { Outline } from './Outline'
import './workspace.css'

const Notes = lazy(() => import('./notes/Notes'))
const narrow = () => matchMedia('(max-width: 760px)').matches

function focusEditor(workspace: HTMLElement | null) {
  const outline = workspace?.querySelector<HTMLElement>('[data-level="1"][aria-pressed="true"]')
  const target = outline ?? workspace?.querySelector<HTMLElement>('.source-pane .cm-content')
  target?.focus()
}

type Props = {
  project?: Project
  pins: WorkspacePins
  visit?: ReadingVisit
  workspaceFile?: WorkspaceFile
  workspaceLevel?: Level | null
  searchHit?: SearchHit
  peekPosition?: BufferState['peekPosition']
  path: string
  initialText: string
  startEditing?: boolean
  text: string
  original: string
  readOnly: boolean
  onNoteStatus: (status: NoteStatus) => void
  onChange: (text: string) => void
  busy: 'Creating' | 'Opening' | 'Reloading' | 'Saving' | 'Copying' | null
  folder: ReactNode
  actions: (workspace: WorkspaceActions, context?: ReactNode, rail?: RailTools) => ReactNode
}

export default function Workspace({ project, pins, visit, readOnly, workspaceFile, workspaceLevel, searchHit, peekPosition, path, initialText, startEditing, text, original, onNoteStatus, onChange, busy, folder, actions }: Props) {
  const { settings, save, fileSummaries, setFileSummaries } = useReaderPreferences()
  const { defaultLevel, display, blockSummaries, summaryPlacement, focusDimming } = settings
  const [initialLevel] = useState(startEditing ? 4 : workspaceLevel ?? defaultLevel)
  const [initialPosition] = useState(() => {
    if (searchHit) return
    const saved = visit?.read() ?? pins.active?.read()
    if (!peekPosition) return saved
    const { line, column, level } = peekPosition
    return { line, column, level: saved?.level ?? (level && level !== 1 ? level : initialLevel) }
  })
  const relative = workspaceFile?.relativePath
  const relatedTo = relative && (sourceExtension.test(relative) || /\.py$/i.test(relative) || relative.endsWith('.rs')) ? relative : undefined
  const reference = useReference(workspaceFile, path)
  const peekImport = useImportPeek(workspaceFile, path)
  const [distractionFree, setDistractionFree] = useState(false)
  const [view, setPanel] = useState<Panel | 'diagram' | 'directDiagram' | 'peek' | 'peekContext' | null>(
    peekPosition && workspaceFile && !searchHit ? 'peek' : null)
  const diagram = view === 'diagram' || view === 'directDiagram'
  const [expandedAt, setExpandedAt] = useState<string>()
  const checkingPeek = view === 'peek'
  const panel = diagram || view === 'peekContext' ? 'context' : checkingPeek ? null : view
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
  const [jumpTo, setJump] = useState<{ line: number; requestId: number; offset?: number }>()
  const history = useSessionHistory(readOnly, () => focusEditor(workspace.current))
  const recovery = useRecoveryDraft(path, text, text !== original, readOnly || !!busy || history.open)
  const reader = useReaderNavigation(path, expanded || inspecting)
  const completionsEnabled = settings.localCompletions && !!reader.actions.symbols && !readOnly
  const trail = useSymbolTrail(settings.symbolBreadcrumbs && !!reader.actions.symbols, completionsEnabled, visit, pins.active, inspecting || checkingPeek)
  const localCompletions = completionsEnabled && !trail.outline
  const [miss, setMiss] = useState<{ requestId: number; error: string }>()

  function revealSource() {
    if ((expanded || annotating) && narrow()) setPanel(null)
  }

  function onSearchHitResult(requestId: number, error?: string) {
    if (requestId !== searchHit?.requestId) return
    setMiss(error ? { requestId, error } : undefined)
    if (!error) revealSource()
  }

  function jump(line: number, offset?: number) {
    setJump(last => ({ line, offset, requestId: (last?.requestId ?? 0) + 1 }))
    revealSource()
  }

  const jumps = useJumpPicker(revealSource)
  useLayoutEffect(() => {
    if (jumps.restored) focusEditor(workspace.current)
  }, [jumps.restored])

  const bookmarks = useBookmarkPicker(path, text, jump)
  const syntax = useSyntaxPicker(jump)
  function browseFromControls() {
    focusEditor(workspace.current)
    blocks.browseBlocks()
  }

  const { canInspect } = reader.actions
  const { checkingBlock, checkBlockCommands, canSelect } = useBlockCommandCheck(workspace, path, canInspect, localCompletions)
  const showSummary = canInspect && blockSummaries && summaryPlacement !== 'file' && !fileSummaries && !inspecting
  const context = useBlockContext(inspecting || showSummary || checkingBlock || checkingPeek, jump, reader.travels + jumps.restored)
  const blocks = useBlockPicker(jump, workspace, inspecting ? context.follow : undefined, () => setPanel('context'))
  useLayoutEffect(() => {
    if (!checkingPeek) return
    const { position } = trail
    if (!peekPosition || !relative || searchHit || text !== initialText ||
        (position && (position.line !== peekPosition.line || position.column !== peekPosition.column))) {
      setPanel(null)
      return
    }
    const { block } = context
    if (!block || !position) return
    setPanel(block.kind === 'function' && block.name === peekPosition.query ? 'peekContext' : null)
  }, [checkingPeek, peekPosition, relative, searchHit, text, initialText, trail.position, context.block])
  const walkthrough = useWalkthroughCommand(checkingBlock, path, text, context.block, () => {
    if (!inspecting) context.reset()
    setPanel('context')
  })
  const views = (inspecting || checkingBlock) && context.block
    ? diagramViews(path, context.block, !!workspaceFile, view === 'directDiagram') : undefined
  const diagramKey = [jumps.restored, jumpTo?.requestId, searchHit?.requestId, reader.props.command?.requestId,
    reference.request?.requestId, workspaceFile?.id].join(':')
  const fullDiagram = expandedAt === diagramKey && diagram && !!views && !history.open
  const evidence = useEvidenceLine(inspecting && !fullDiagram ? context.block : null, path, text, workspaceFile)
  useLayoutEffect(() => {
    if (expandedAt === undefined || fullDiagram) return
    setExpandedAt(undefined)
    if (!panel && expandedAt === diagramKey) focusEditor(workspace.current)
  }, [expandedAt, fullDiagram, panel, diagramKey])
  const hint = showSummary && settings.tradeoffHints && context.block ? tradeoffHint(context.block) : undefined
  const openContext = () => toggle('context', !!hint)
  const inlineSummary = showSummary && summaryPlacement === 'inline' && context.block?.summary
    ? { block: context.block, hint, open: openContext } : undefined

  function change(value: string) {
    jumps.close()
    bookmarks.close()
    syntax.close()
    blocks.close()
    if (checkingBlock) checkBlockCommands(false)
    reader.invalidate()
    reference.invalidate()
    context.invalidate()
    if (annotating) anchor.change(value)
    else onChange(value)
  }

  function toggle(next: Panel, expandTradeoffs = false) {
    if (next === 'context' && !canInspect) return
    context.reset(expandTradeoffs)
    setPanel(panel === next ? null : next)
    if (panel === next && !fullDiagram) focusEditor(workspace.current)
  }

  function focusPanel(target: Panel) {
    workspace.current?.querySelector<HTMLButtonElement>('#' + target + ' button:enabled:not(.block-steps button)')?.focus()
  }

  const openFileSummary: FileSummaries = (line, offset, hint) => {
    context.openFileSummary(line, offset, hint)
    setPanel('context')
  }

  function openDiagram() {
    if (inspecting) focusPanel('context')
    else context.reset()
    setPanel('directDiagram')
  }

  useLayoutEffect(() => {
    const reference = workspace.current?.querySelector<HTMLElement>('[data-reference] .cm-content:focus')
    if (reference) EditorView.findFromDOM(reference)?.focus()
  }, [distractionFree])

  function toggleDistractionFree() {
    const active = document.activeElement
    if (!workspace.current?.contains(active) || (!distractionFree && active?.closest('.glimpse-tools'))) {
      focusEditor(workspace.current)
    }
    setDistractionFree(value => !value)
  }

  function panelKey(event: KeyboardEvent<HTMLElement>) {
    if (event.target instanceof Element && event.target.closest('[data-reference]')) return
    if (!['F8', 'F9'].includes(event.key) || event.nativeEvent.isComposing) return
    if (document.querySelector('dialog[open]')) return
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    event.preventDefault()
    if (event.repeat) return
    const target = event.key === 'F9' ? 'notes' : 'context'
    if (panel !== target) toggle(target)
    else focusPanel(target)
  }

  const [toolsHost, setToolsHost] = useState<HTMLDivElement | null>(null)
  const files = useProjectPanel(distractionFree || fullDiagram || reference.request ? undefined : project,
    !!panel, () => setPanel(null), () => focusEditor(workspace.current))

  return <>
    <FileBar editorTools={!reader.actions.symbols &&
      <div className="text-tools" ref={setToolsHost} inert={busy === 'Opening' || busy === 'Reloading'} />}
      projectControl={files.control} browseJumps={jumps.open} bookmarks={bookmarks.open} readingKeys={settings.readingKeys}
      wrap={display.wrap} toggleWrap={() => save({ ...settings, display: { ...display, wrap: !display.wrap } })}
      fileSummaries={fileSummaries} toggleFileSummaries={() => setFileSummaries(!fileSummaries)}
      listIssues={syntax.listIssues} browseBlocks={blocks.browseBlocks}
      distractionFree={distractionFree} toggleDistractionFree={toggleDistractionFree}
      checkBlockCommands={checkBlockCommands} {...canSelect(text, context.block)}
      startWalkthrough={walkthrough.start} openDiagram={views?.direct ? openDiagram : undefined}
      path={path} trail={distractionFree ? undefined : trail.items} jump={jump} panel={panel} panelKey={panelKey} toggle={toggle} folder={folder} actions={actions}
      busy={!!busy} noteStatus={notes.status} history={history.show} openSection={history.openSection}
      relatedTo={relatedTo}
      reference={workspaceFile ? () => reference.choose(true) : undefined} {...reader.actions} />
    {!distractionFree && <PinRow pins={pins} focus={() => focusEditor(workspace.current)} />}
    <main ref={mount} className="workspace" inert={busy === 'Opening' || busy === 'Reloading'}
      onKeyDown={panelKey}>
      {files.mounted && project && <ProjectFiles key={project.id} project={project} path={path} original={original} dirty={text !== original} focusEditor={() => focusEditor(workspace.current)}
        disabled={!!busy || notes.status !== 'clean'} />}
      <Outline items={reader.items ?? []} expanded={expanded} jump={jump} />
      <div className="source-split" inert={fullDiagram}>
        <div className="source-pane" id="primary-source">
          <Editor toolsHost={toolsHost} readingKeys={settings.readingKeys} distractionFree={distractionFree} startEditing={startEditing} readOnly={readOnly} {...reader.props} {...history.editor} initialText={initialText} path={path} onChange={change}
            localCompletions={localCompletions} initialPosition={initialPosition} {...trail.props}
            searchHit={searchHit} onSearchHitResult={onSearchHitResult}
            onJumpHistory={jumps.onJumpHistory} onSyntaxIssues={syntax.onSyntaxIssues} onBlockDigest={blocks.onBlockDigest}
            fileTradeoffHints={settings.tradeoffHints}
            fileSummaries={canInspect && fileSummaries ? openFileSummary : undefined}
            onBrowseBlocks={canInspect ? browseFromControls : undefined}
            onAnchorChange={anchor.onAnchorChange}
            onContextChange={context.onContextChange} evidenceLine={evidence.line} inlineSummary={inlineSummary}
            peekImport={peekImport} openImport={reference.openImport}
            initialLevel={initialLevel} previewLines={settings.previewLines} smartPairs={settings.smartPairs}
            display={display} blockTreatment={settings.blockTreatment} focusDimming={focusDimming} jumpTo={jumpTo} />
          {showSummary && summaryPlacement === 'bottom' &&
            <BlockSummary hint={hint} summary={context.block?.summary} open={openContext} />}
        </div>
        {workspaceFile && <ReferenceSplit key={workspaceFile.id} id={workspaceFile.id} path={path}
          current={workspaceFile.relativePath} reference={reference}
          focus={() => focusEditor(workspace.current)} settings={settings} />}
      </div>
      <OpenReference value={destination => {
        reference.open(destination)
        if (narrow()) setPanel(null)
      }}>
        {inspecting ? <ContextPanel autoFocus={view !== 'peekContext'} walkthrough={walkthrough.request} evidence={evidence.handlers} expandStrengths={context.expandStrengths} expandTradeoffs={context.expandTradeoffs}
          browseBlocks={canInspect ? blocks.browseFromContext : undefined}
          steps={{ items: reader.items, position: trail.position, move: action => {
            context.reset()
            reader.actions.editor(action)
          } }}
          enlarged={fullDiagram} toggleSize={() => setExpandedAt(fullDiagram ? undefined : diagramKey)}
          views={views} diagram={diagram} toggleDiagram={() => setPanel(diagram ? 'context' : 'diagram')}
          workspaceFile={workspaceFile} original={original} path={path} text={text} block={context.block}
          navigationId={reader.travels + jumps.restored + (searchHit?.requestId ?? 0) + (jumpTo?.requestId ?? 0)} close={() => toggle('context')}
          showDeclaration={block => showDeclaration(workspace.current, path, block, reader.actions.editor, jump)}
          jump={context.evidence} follow={context.follow} back={context.back} /> : <aside id="context" hidden />}
      </OpenReference>
      {annotating ? <Suspense fallback={<span role="status">Loading notes…</span>}>
        <Notes store={notes} caret={anchor.caret} text={text} jump={jump} close={() => toggle('notes')} />
      </Suspense> : <aside id="notes" hidden />}
    </main>
    {miss && miss.requestId === searchHit?.requestId && <div className="notice" role="alert">
      <span>{miss.error}</span>
      <button className="action" onClick={() => setMiss(undefined)}>Dismiss</button>
    </div>}
    {jumps.picker}
    {bookmarks.picker}
    {syntax.picker}
    {blocks.picker}
    {reader.picking && <SymbolPicker items={reader.items} jump={jump} close={reader.close} />}
    {recovery.notice && !history.open && <div className="notice" role="status">
      <span>{recovery.notice} · History → Recovery draft</span>
      <button className="action" onClick={recovery.dismiss}>Dismiss</button>
    </div>}
    {history.open && <History recovery={recovery} path={path} buffer={text} dirty={text !== original} controls={history.dialog} />}
  </>
}
