import { useState } from 'react'
import { isPython } from './editor/languages'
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
  dirty: boolean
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

export function ContextPanel({ workspaceFile, dirty, path, text, navigationId, block, close, jump, follow, back }: Props) {
  const [diagram, setDiagram] = useState(false)
  return <aside id="context" aria-labelledby="context-title" onKeyDown={event => {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }}>
    <header>
      <h2 id="context-title">Context</h2>
      {back && <button className="action" onClick={back}>Back</button>}
      {block && <button className="action" onClick={() => setDiagram(!diagram)}>
        {diagram ? 'Evidence' : 'Diagram'}
      </button>}
      <button className="action" aria-label="Close context" onClick={close} autoFocus>Close</button>
    </header>
    {isPython(path) ? <p role="status">Block context is unavailable for Python. Use Outline or Go to Symbol to browse classes, methods and functions.</p>
      : !block ? <p role="status">Place the caret in a JavaScript or TypeScript function or method.</p>
      : diagram ? <ContextDiagram key={[block.revision, block.line, block.endLine, block.name].join(':')}
          block={block} jump={jump} follow={follow} />
      : <section key={block.line + '-' + block.name} aria-label={block.name}>
        <button className="action declaration" onClick={() => jump(block.line)}
          aria-label={'Show ' + block.name + ' at line ' + block.line}>
          <span>{block.kind}</span><span>{range(block.line, block.endLine)}</span>
          <code>{block.signature || block.name}</code>
        </button>
        <SourceInsights summary={block.summary} insights={block.insights} jump={jump} />
        <ContextPreview key={block.revision + '-' + navigationId} block={block} text={text}
          filename={path.split(/[\\/]/).at(-1) ?? ''} />
        {block.documentation && <p className="documentation">{block.documentation}</p>}
        {block.partial && <p className="partial" role="status">Partial context · Some details may be missing.</p>}
        <Callers block={block} follow={follow} />
        {workspaceFile && !dirty && block.kind === 'function' && /^export\b/.test(block.signature) &&
          <WorkspaceCallers key={navigationId} {...workspaceFile} path={path} text={text} block={block} />}
        {workspaceFile && block.imports?.length ? <ImportPeek items={block.imports}
          workspaceId={workspaceFile.id} path={path} /> : null}
        {block.facts.length > 0 && <ol aria-label="Source evidence">
          {block.facts.map(({ kind, label, line, targetLine }, index) =>
            <li key={index}>
              <button className="action evidence" onClick={() => jump(line)}
                aria-label={(kind === 'import' ? label : kind + ' ' + label) + ', line ' + line}>
                {kind !== 'import' && <span>{kind}</span>}<code>{label}</code><small>L{line}</small>
              </button>
              {targetLine !== undefined && <button className="action definition"
                aria-label={'Go to definition of ' + label + ' at line ' + targetLine}
                onClick={() => follow(targetLine, line)}>Definition · L{targetLine}</button>}
            </li>
          )}
        </ol>}
      </section>}
  </aside>
}
