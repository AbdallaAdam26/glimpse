import { isPython, supportsAnalysis, supportsContext } from './editor/languages'
import { callerTarget } from './context/workspace/callerPaths'
import { SinceLastSave } from './context/SinceLastSave'
import { ContextFrame } from './context/ContextFrame'
import { DiagramSize } from './context/flow/DiagramSize'
import { SourceEvidence } from './context/SourceEvidence'
import type { BlockContext } from './editor/blockContext'
import type { diagramViews } from './context/flow/diagramViews'
import { ContextDiagram } from './context/flow/ContextDiagram'
import { BlockIsolation } from './context/BlockIsolation'
import { ContextPreview } from './context/preview/ContextPreview'
import { ImportPeek } from './context/ImportPeek'
import type { WorkspaceFile } from './search/search'
import { WorkspaceCallers } from './context/workspace/WorkspaceCallers'
import { Callers } from './context/Callers'
import { BlockExplanation } from './intelligence'
import { BlockWalkthrough } from './intelligence/BlockWalkthrough'
import './context.css'

type Props = {
  workspaceFile?: WorkspaceFile
  original: string
  path: string
  text: string
  navigationId: number
  block: BlockContext | null
  expandTradeoffs: boolean
  views: ReturnType<typeof diagramViews>
  diagram: boolean
  enlarged: boolean
  toggleSize: () => void
  toggleDiagram: () => void
  close: () => void
  jump: (line: number) => void
  follow: (target: number, origin: number, offset?: number) => void
  back?: () => void
}

function range(start: number, end: number) {
  return start === end ? 'L' + start : 'L' + start + '–' + end
}

export function ContextPanel({ workspaceFile: workspace, original, path, text, navigationId, block, expandTradeoffs,
  views, diagram, toggleDiagram, enlarged, toggleSize, close, jump, follow, back }: Props) {
  const dirty = text !== original
  const analysis = supportsAnalysis(path)
  const language = isPython(path) ? 'Python' : analysis ? 'JavaScript or TypeScript' : 'Rust'
  return <ContextFrame language={language} close={close} restore={enlarged ? toggleSize : undefined}>
    <header>
      <h2 id="context-title">Context</h2>
      {back && <button className="action" onClick={back}>Back</button>}
      {views && <button className="action" onClick={toggleDiagram}>
        {diagram ? 'Evidence' : 'Diagram'}
      </button>}
      {views && diagram && <DiagramSize enlarged={enlarged} toggle={toggleSize} />}
      <button className="action" aria-label="Close context" onClick={close} autoFocus>Close</button>
    </header>
    {!block ? <p role="status">Place the caret in a {language} function or method.</p>
      : views && diagram ? <div className="context-views"
          key={[workspace?.id, path, block.revision, block.line, block.endLine, block.name].join(':')}>
          <ContextDiagram views={views} workspace={workspace}
            block={block} path={path} text={text} jump={jump} follow={follow} />
        </div>
      : <section key={block.line + '-' + block.name} aria-label={block.name}>
        <button className="action declaration" onClick={() => jump(block.line)}
          aria-label={'Show ' + block.name + ' at line ' + block.line}>
          <span>{block.kind}</span><span>{range(block.line, block.endLine)}</span>
          <code>{block.signature || block.name}</code>
        </button>
        <BlockExplanation block={block} path={path} text={text} dirty={dirty} jump={jump} expandTradeoffs={expandTradeoffs}
          workspace={workspace && { id: workspace.id, relativePath: workspace.relativePath }} />
        {dirty && supportsContext(path) && <SinceLastSave path={path} original={original} current={text} block={block} jump={jump} />}
        <div className="block-tools">
          <BlockIsolation path={path} text={text} block={block} jump={jump} />
          <ContextPreview key={[block.revision, navigationId, workspace?.id].join(':')} block={block} text={text}
            workspace={workspace && { id: workspace.id, path, current: workspace.relativePath }}
            filename={path.split(/[\\/]/).at(-1) ?? ''} />
        </div>
        {block.documentation && <p className="documentation">{block.documentation}</p>}
        {block.partial && <p className="partial" role="status">Partial context · Some details may be missing.</p>}
        <Callers block={block} follow={follow} />
        {workspace && !dirty && block.kind === 'function' && callerTarget(path, block.signature) &&
          <WorkspaceCallers key={navigationId} {...workspace} path={path} text={text} block={block} />}
        {workspace && block.imports?.length ? <ImportPeek key={workspace.id} items={block.imports}
          workspace={workspace} path={path} /> : null}
        <BlockWalkthrough block={block} path={path} text={text} jump={jump} />
        <SourceEvidence key={[block.revision, block.sourceRanges?.find(range => range.kind === 'block')?.from].join(':')}
          facts={block.facts} language={language} jump={jump} follow={follow} />
      </section>}
  </ContextFrame>
}
