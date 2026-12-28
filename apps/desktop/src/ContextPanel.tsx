import { useState } from 'react'
import { isPython, supportsAnalysis, supportsContext } from './editor/languages'
import { callerTarget } from './context/workspace/callerPaths'
import { SinceLastSave } from './context/SinceLastSave'
import { SourceEvidence } from './context/SourceEvidence'
import type { BlockContext } from './editor/blockContext'
import { diagramViews } from './context/flow/diagramViews'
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
  close: () => void
  jump: (line: number) => void
  follow: (target: number, origin: number, offset?: number) => void
  back?: () => void
}

function range(start: number, end: number) {
  return start === end ? 'L' + start : 'L' + start + '–' + end
}

export function ContextPanel({ workspaceFile: workspace, original, path, text, navigationId, block, expandTradeoffs, close, jump, follow, back }: Props) {
  const [diagram, setDiagram] = useState(false)
  const dirty = text !== original
  const analysis = supportsAnalysis(path)
  const language = isPython(path) ? 'Python' : analysis ? 'JavaScript or TypeScript' : 'Rust'
  const views = block && diagramViews(path, block, !!workspace)
  return <aside id="context" data-language={language} aria-labelledby="context-title" onKeyDown={event => {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }}>
    <header>
      <h2 id="context-title">Context</h2>
      {back && <button className="action" onClick={back}>Back</button>}
      {views && <button className="action" onClick={() => setDiagram(!diagram)}>
        {diagram ? 'Evidence' : 'Diagram'}
      </button>}
      <button className="action" aria-label="Close context" onClick={close} autoFocus>Close</button>
    </header>
    {!block ? <p role="status">Place the caret in a {language} function or method.</p>
      : views && diagram ? <ContextDiagram views={views} workspace={workspace}
          key={[workspace?.id, path, block.revision, block.line, block.endLine, block.name].join(':')}
          block={block} path={path} text={text} jump={jump} follow={follow} />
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
        <SourceEvidence facts={block.facts} language={language} jump={jump} follow={follow} />
      </section>}
  </aside>
}
