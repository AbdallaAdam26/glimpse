import { useState } from 'react'
import { isPython } from './editor/languages'
import { sourceExtension } from './editor/modulePaths'
import { SinceLastSave } from './context/SinceLastSave'
import { SourceEvidence } from './context/SourceEvidence'
import type { BlockContext } from './editor/blockContext'
import { ContextDiagram } from './context/flow/ContextDiagram'
import { ContextPreview } from './context/preview/ContextPreview'
import { ImportPeek } from './context/ImportPeek'
import type { WorkspaceFile } from './search/search'
import { WorkspaceCallers } from './context/workspace/WorkspaceCallers'
import { Callers } from './context/Callers'
import { SourceInsights } from './context/SourceInsights'
import './context.css'
import './context/insights.css'

type Props = {
  workspaceFile?: WorkspaceFile
  original: string
  path: string
  text: string
  navigationId: number
  block: BlockContext | null
  close: () => void
  jump: (line: number) => void
  follow: (target: number, origin: number) => void
  back?: () => void
}

function range(start: number, end: number) {
  return start === end ? 'L' + start : 'L' + start + '–' + end
}

export function ContextPanel({ workspaceFile: workspace, original, path, text, navigationId, block, close, jump, follow, back }: Props) {
  const [diagram, setDiagram] = useState(false)
  const dirty = text !== original
  const workspaceFile = sourceExtension.test(path) ? workspace : undefined
  const python = isPython(path)
  const hasDiagram = block && (!python || block.branchFlow?.guards.length || block.facts.some(fact => fact.kind === 'call'))
  return <aside id="context" aria-labelledby="context-title" onKeyDown={event => {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }}>
    <header>
      <h2 id="context-title">Context</h2>
      {back && <button className="action" onClick={back}>Back</button>}
      {hasDiagram && <button className="action" onClick={() => setDiagram(!diagram)}>
        {diagram ? 'Evidence' : 'Diagram'}
      </button>}
      <button className="action" aria-label="Close context" onClick={close} autoFocus>Close</button>
    </header>
    {!block ? <p role="status">Place the caret in a {python ? 'Python' : 'JavaScript or TypeScript'} function or method.</p>
      : hasDiagram && diagram ? <ContextDiagram key={[block.revision, block.line, block.endLine, block.name].join(':')}
          block={block} pythonSource={python ? text : undefined} jump={jump} follow={follow} />
      : <section key={block.line + '-' + block.name} aria-label={block.name}>
        <button className="action declaration" onClick={() => jump(block.line)}
          aria-label={'Show ' + block.name + ' at line ' + block.line}>
          <span>{block.kind}</span><span>{range(block.line, block.endLine)}</span>
          <code>{block.signature || block.name}</code>
        </button>
        <SourceInsights summary={block.summary} insights={block.insights} jump={jump} />
        {dirty && <SinceLastSave path={path} original={original} current={text} block={block} jump={jump} />}
        <ContextPreview key={[block.revision, navigationId, workspace?.id].join(':')} block={block} text={text}
          workspace={workspace && { id: workspace.id, path, current: workspace.relativePath }}
          filename={path.split(/[\\/]/).at(-1) ?? ''} />
        {block.documentation && <p className="documentation">{block.documentation}</p>}
        {block.partial && <p className="partial" role="status">Partial context · Some details may be missing.</p>}
        <Callers block={block} follow={follow} />
        {workspaceFile && !dirty && block.kind === 'function' && /^export\b/.test(block.signature) &&
          <WorkspaceCallers key={navigationId} {...workspaceFile} path={path} text={text} block={block} />}
        {workspaceFile && block.imports?.length ? <ImportPeek items={block.imports}
          workspaceId={workspaceFile.id} path={path} /> : null}
        <SourceEvidence facts={block.facts} python={python} jump={jump} follow={follow} />
      </section>}
  </aside>
}
