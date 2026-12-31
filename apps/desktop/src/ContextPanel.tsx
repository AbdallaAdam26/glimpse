import { useLayoutEffect, useRef, useState } from 'react'
import { isPython, supportsAnalysis, supportsContext } from './editor/languages'
import { callerTarget } from './context/workspace/callerPaths'
import { SinceLastSave } from './context/SinceLastSave'
import { BlockSteps, type Steps } from './context/BlockSteps'
import { Documentation } from './context/Documentation'
import { Declaration } from './context/Declaration'
import { ContextIcon } from './context/ContextIcon'
import { ContextFrame } from './context/ContextFrame'
import { DiagramSize } from './context/flow/DiagramSize'
import type { EvidenceHandlers } from './context/useEvidenceLine'
import { SourceEvidence } from './context/SourceEvidence'
import type { BlockContext } from './editor/blockContext'
import type { diagramViews } from './context/flow/diagramViews'
import { useCallPathReturn, type Origin } from './context/flow/useCallPathReturn'
import { ContextDiagram } from './context/flow/ContextDiagram'
import { InspectorDiagram, type DiagramMode } from './context/flow/InspectorDiagram'
import { FunctionDetails } from './context/FunctionDetails'
import { Glyph } from './ui/Glyph'
import { BlockIsolation } from './context/BlockIsolation'
import { ContextPreview } from './context/preview/ContextPreview'
import { ImportPeek } from './context/ImportPeek'
import type { WorkspaceFile } from './search/search'
import { WorkspaceCallers } from './context/workspace/WorkspaceCallers'
import { Callers } from './context/Callers'
import { useReaderPreferences } from './useReaderSettings'
import { BlockExplanation } from './intelligence'
import { BlockWalkthrough } from './intelligence/BlockWalkthrough'
import './context.css'
import { Presentation } from './explain/Presentation'
import { useExplainPage } from './explain/useExplainPage'

type Props = {
  autoFocus?: boolean
  browseBlocks?: () => void
  workspaceFile?: WorkspaceFile
  original: string
  path: string
  text: string
  evidence: EvidenceHandlers
  steps: Steps
  walkthrough: { id: number; block?: BlockContext }
  navigationId: number
  block: BlockContext | null
  expandStrengths?: boolean
  expandTradeoffs: boolean
  views: ReturnType<typeof diagramViews>
  diagram: boolean
  enlarged: boolean
  toggleSize: () => void
  toggleDiagram: () => void
  close: () => void
  showDeclaration: (block: BlockContext) => void
  jump: (line: number) => void
  follow: (target: number, origin: number | Origin, offset?: number) => void
  back?: () => Origin
}

type WalkthroughOrigin = {
  block: BlockContext
  text: string
  path: string
  id?: string
  relativePath?: string
}

export function ContextPanel({ autoFocus = true, browseBlocks, workspaceFile: workspace, original, path, text, evidence, steps, walkthrough, navigationId, block, expandStrengths, expandTradeoffs,
  views, diagram, toggleDiagram, enlarged, toggleSize, close, showDeclaration, jump, follow, back }: Props) {
  const { localOnly } = useReaderPreferences()
  const [origin, setOrigin] = useState<WalkthroughOrigin>()
  const resume = !!origin && !!block && origin.block !== block && origin.block.revision === block.revision &&
    origin.path === path && origin.text === text && origin.id === workspace?.id && origin.relativePath === workspace?.relativePath

  useLayoutEffect(() => {
    if (origin) queueMicrotask(() => setOrigin(current => current === origin ? undefined : current))
  }, [origin])

  const move: Steps['move'] = action => {
    const open = section.current?.querySelector('.block-walkthrough [role="region"]:not([hidden])')
    setOrigin(open && block ? { block, text, path, id: workspace?.id, relativePath: workspace?.relativePath } : undefined)
    steps.move(action)
  }

  const scope = JSON.stringify([workspace?.id, path, block?.revision, block?.line, block?.endLine, block?.name,
    block?.sourceRanges?.find(range => range.kind === 'block')?.from])
  const trail = useCallPathReturn(scope, diagram, back)
  const [expandedView, setExpandedView] = useState<{scope: string; mode: DiagramMode}>()
  const mode = expandedView?.scope === scope ? expandedView.mode : undefined
  const dirty = text !== original
  const analysis = supportsAnalysis(path)
  const language = isPython(path) ? 'Python' : analysis ? 'JavaScript or TypeScript' : 'Rust'
  const detailed = !!(block && views && diagram)
  const inlineDetail = mode === 'Data' || (mode === 'Flow' && !views?.branches)
  const requested = mode === 'Calls' ? 'Relationships' : mode

  const {page, section, buttons, back: returnToText} = useExplainPage(scope, !!block, walkthrough.id, detailed, !!(expandStrengths || expandTradeoffs))
  const diagramProps = block && {
    block, path, text, evidence, jump, follow, views,
    expand: views ? (next: DiagramMode) => { setExpandedView({scope, mode: next}); toggleDiagram() } : undefined,
    fromLine: steps.position?.line ?? 0, toLine: steps.position?.line ?? 0,
  }

  return <ContextFrame language={language} close={page ? returnToText : close} restore={enlarged ? toggleSize : undefined}>
    <header>
      <h2 id="context-title" aria-label="Explain · Context">Explain</h2>
      {page ? <button className="action context-back" aria-label="Back to explanation" title="Back to explanation" onClick={returnToText}>
        <ContextIcon name="back" />
      </button> : back && <button className="action context-back" aria-label="Back" title="Back" onClick={trail.back}>
        <ContextIcon name="back" />
      </button>}
      {detailed && <button className="action context-mode" aria-label="Evidence" title="Back to explanation" onClick={toggleDiagram}>
        <ContextIcon name="evidence" /><span>Explanation</span>
      </button>}
      {detailed && <DiagramSize enlarged={enlarged} toggle={toggleSize} />}
      {buttons}
      {views && !detailed && !page && <button className="action" aria-label="Diagram" title="Detailed diagram"
        onClick={() => diagramProps?.expand?.(views.branches ? 'Flow' : 'Calls')}><Glyph name="diagram" size={14} /></button>}
      {!page && !enlarged && <BlockSteps {...steps} move={move} browse={block && !detailed ? browseBlocks : undefined} />}
      <button className="action" aria-label="Close context" title={enlarged ? 'Close Explain' : 'Close Explain · Esc'} onClick={close} autoFocus={autoFocus}>
        <ContextIcon name="close" />
      </button>
    </header>
    {!block ? <p>
      <span role="status">{steps.position?.level === 1
        ? 'Select a function or method in Outline.'
        : 'Place the caret in a ' + language + ' function or method.'}</span>
      {browseBlocks && <button type="button" className="action browse-blocks" aria-haspopup="dialog"
        onClick={event => {
          event.currentTarget.focus()
          browseBlocks()
        }}>Browse block summaries</button>}
    </p>
      : views && diagram ? <div className="context-views"
          key={scope} ref={trail.panel} onClickCapture={trail.capture}>
          <ContextDiagram resume={trail.resume} evidence={enlarged ? undefined : evidence}
            views={requested && (inlineDetail || views.choices.includes(requested)) ? { ...views, initial: requested } : views}
            customView={inlineDetail ? {name: mode, content: <section className="explain-expanded" aria-label={block.name}>
            <h3>{block.name} · {mode}</h3>
            <InspectorDiagram standalone initialMode={mode} block={block} path={path} text={text}
              jump={jump} follow={follow} views={views} evidence={evidence}
              fromLine={steps.position?.line ?? 0} toLine={steps.position?.line ?? 0} />
            </section>} : undefined}
            workspace={workspace}
            block={block} path={path} text={text} jump={jump}
            follow={(line, origin, offset) => follow(line, trail.origin(origin), offset)} />
        </div>
      : <section ref={section} key={block.line + '-' + block.name} aria-label={block.name}>
        <Declaration path={path} block={block} show={showDeclaration} />
        <div hidden={!!page}>
          {diagramProps && <Presentation key={scope} {...diagramProps} initialMode={mode} />}
          <div className="block-tools">
            <BlockWalkthrough key={'walkthrough:' + walkthrough.id} start={walkthrough.block === block}
              onEvidenceLine={evidence.walkthrough} block={block} path={path} text={text} jump={jump} resume={resume}
              workspace={workspace && { id: workspace.id, relativePath: workspace.relativePath }} />
            <BlockIsolation path={path} text={text} block={block} jump={jump} />
            <ContextPreview key={[block.revision, navigationId, workspace?.id].join(':')} block={block} text={text}
              workspace={workspace && { id: workspace.id, path, current: workspace.relativePath }}
              filename={path.split(/[\\/]/).at(-1) ?? ''} />
          </div>
          {block.documentation && block.summary && <Documentation key={scope} text={block.documentation} summary={block.summary?.text} />}
          {dirty && supportsContext(path) && <SinceLastSave path={path} original={original} current={text} block={block} jump={jump} />}
          {block.partial && <p className="partial" role="status">Partial context · Some details may be missing.</p>}
        </div>
        {page === 'Connections' && diagramProps && <div className="explain-page">
          <h4 className="explain-page-title">Connections</h4>
          <InspectorDiagram {...diagramProps} initialMode={mode ?? 'Calls'} />
          <div className="block-connections" role="group" aria-label="Connections">
            <h4>Function details</h4>
            <FunctionDetails path={path} block={block} jump={jump} follow={follow} onEvidenceLine={evidence.row} />
            <Callers key={'local-callers:' + scope} block={block} follow={follow} />
            {workspace && !dirty && block.kind === 'function' && callerTarget(path, block.signature) &&
              <WorkspaceCallers key={'callers:' + navigationId} {...workspace} path={path} text={text} block={block} />}
            {workspace && block.imports?.length ? <ImportPeek key={'peek:' + workspace.id} items={block.imports}
              workspace={workspace} path={path} /> : null}
          </div>
        </div>}
        {page === 'Source evidence' && <div className="explain-page">
          <h4 className="explain-page-title">Source evidence</h4>
          <BlockExplanation localOnly={localOnly} onEvidenceLine={evidence.claim} block={block} path={path} text={text} dirty={dirty} jump={jump}
            expandStrengths={expandStrengths} expandTradeoffs={expandTradeoffs}
            workspace={workspace && { id: workspace.id, relativePath: workspace.relativePath }} />
          <SourceEvidence all key={['evidence', block.revision, block.sourceRanges?.find(range => range.kind === 'block')?.from].join(':')}
            onEvidenceLine={evidence.row} block={block} language={language} jump={jump} follow={follow} />
        </div>}
      </section>}
  </ContextFrame>
}
