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
  const section = useRef<HTMLElement>(null)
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
  const dirty = text !== original
  const analysis = supportsAnalysis(path)
  const language = isPython(path) ? 'Python' : analysis ? 'JavaScript or TypeScript' : 'Rust'
  return <ContextFrame language={language} close={close} restore={enlarged ? toggleSize : undefined}>
    <header>
      <h2 id="context-title">Context</h2>
      {back && <button className="action context-back" aria-label="Back" title="Back" onClick={trail.back}>
        <ContextIcon name="back" />
      </button>}
      {!enlarged && <BlockSteps {...steps} move={move} browse={block && !(views && diagram) ? browseBlocks : undefined} />}
      {views && <button className="action context-mode" onClick={event => {
        event.currentTarget.focus({ preventScroll: true })
        toggleDiagram()
      }}>
        <ContextIcon name={diagram ? 'evidence' : 'diagram'} />
        {diagram ? 'Evidence' : 'Diagram'}
      </button>}
      {views && diagram && <DiagramSize enlarged={enlarged} toggle={toggleSize} />}
      <button className="action" aria-label="Close context" title={enlarged ? 'Close context' : 'Close context · Esc'} onClick={close} autoFocus={autoFocus}>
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
          <ContextDiagram resume={trail.resume} evidence={enlarged ? undefined : evidence} views={views} workspace={workspace}
            block={block} path={path} text={text} jump={jump}
            follow={(line, origin, offset) => follow(line, trail.origin(origin), offset)} />
        </div>
      : <section ref={section} key={block.line + '-' + block.name} aria-label={block.name}>
        <Declaration path={path} block={block} show={showDeclaration} />
        <BlockExplanation localOnly={localOnly} onEvidenceLine={evidence.claim} block={block} path={path} text={text} dirty={dirty} jump={jump}
          expandStrengths={expandStrengths} expandTradeoffs={expandTradeoffs}
          workspace={workspace && { id: workspace.id, relativePath: workspace.relativePath }} />
        <div className="block-tools">
          <BlockWalkthrough key={'walkthrough:' + walkthrough.id} start={walkthrough.block === block}
            onEvidenceLine={evidence.walkthrough} block={block} path={path} text={text} jump={jump} resume={resume}
            workspace={workspace && { id: workspace.id, relativePath: workspace.relativePath }} />
          <BlockIsolation path={path} text={text} block={block} jump={jump} />
          <ContextPreview key={[block.revision, navigationId, workspace?.id].join(':')} block={block} text={text}
            workspace={workspace && { id: workspace.id, path, current: workspace.relativePath }}
            filename={path.split(/[\\/]/).at(-1) ?? ''} />
        </div>
        {block.documentation && <Documentation key={scope} text={block.documentation} summary={block.summary?.text} />}
        {dirty && supportsContext(path) && <SinceLastSave path={path} original={original} current={text} block={block} jump={jump} />}
        {block.partial && <p className="partial" role="status">Partial context · Some details may be missing.</p>}
        <Callers key={'local-callers:' + scope} block={block} follow={follow} />
        {workspace && !dirty && block.kind === 'function' && callerTarget(path, block.signature) &&
          <WorkspaceCallers key={'callers:' + navigationId} {...workspace} path={path} text={text} block={block} />}
        {workspace && block.imports?.length ? <ImportPeek key={'peek:' + workspace.id} items={block.imports}
          workspace={workspace} path={path} /> : null}
        <SourceEvidence key={['evidence', block.revision, block.sourceRanges?.find(range => range.kind === 'block')?.from].join(':')}
          onEvidenceLine={evidence.row} block={block} language={language} jump={jump} follow={follow} />
      </section>}
  </ContextFrame>
}
