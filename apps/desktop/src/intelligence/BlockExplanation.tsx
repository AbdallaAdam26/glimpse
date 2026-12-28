import { SourceInsights } from '../context/SourceInsights'
import type { BlockContext } from '../editor/blockContext'
import { AccessReview, type AccessWorkspace } from './AccessReview'
import { useEvidence } from './useEvidence'
import { useExplanation, type ResolveExplanation } from './useExplanation'
import '../context/insights.css'
import './explanation.css'

export type BlockExplanationProps = {
  block: BlockContext | null
  path: string
  text: string
  jump: (line: number) => void
  onEvidenceLine?: (line: number | undefined) => void
  expandTradeoffs?: boolean
  dirty?: boolean
  workspace?: AccessWorkspace
  resolve?: ResolveExplanation
}

export function BlockExplanation(props: BlockExplanationProps) {
  const { block, jump, expandTradeoffs, workspace } = props
  const { snapshot, explanation, status, retry } = useExplanation(props)
  const { evidence, handlers } = useEvidence(props)
  if (!block) return null

  const supported = (row: { text: string; line: number }) => {
    return row.text.trim() && Number.isSafeInteger(row.line) && row.line >= 1 &&
      row.line >= block.line && row.line <= block.endLine
  }

  const summary = block.summary && supported(block.summary) ? block.summary : undefined
  const insights = block.insights?.filter(supported)
  const local = summary || insights?.length
  const review = workspace && snapshot && <AccessReview selection={snapshot} id={workspace.id} relativePath={workspace.relativePath}
    path={props.path} block={block} text={props.text} dirty={props.dirty} jump={jump} />
  if (!local && !status && !explanation && !(review && props.resolve)) return review ?? null
  const range = block.sourceRanges?.find(item => item.kind === 'block')
  const key = JSON.stringify([props.path, block.revision, block.line, block.endLine, block.name, range?.from])
  const preview = evidence && <div className="explanation-evidence">
    <small>L{evidence.line}</small>
    <code>{evidence.excerpt}</code>
  </div>

  return <div className="block-explanation" key={key}>
    {!!local && <div role="group" aria-label="Local parser evidence">
      <small>Local parser evidence{block.partial || block.rangesPartial ? ' · Partial' : ''}</small>
      <SourceInsights summary={summary} insights={insights} jump={jump} expandTradeoffs={expandTradeoffs}
        onEvidence={range && !block.partial && !block.rangesPartial ? handlers.local : undefined} />
      <div aria-live="polite" aria-atomic="true">{evidence?.owner === 'local' && preview}</div>
    </div>}
    {status && <div className="explanation-status">
      <small role="status">{status === 'pending' ? 'Requesting explanation…' : 'Explanation unavailable.'}</small>
      {retry && <button type="button" className="action" onClick={retry}>Retry</button>}
    </div>}
    {explanation && <details className="insights" onToggle={event => {
      if (!event.currentTarget.open) handlers.provider(undefined)
    }}>
      <summary>Provider explanation</summary>
      <SourceInsights {...explanation} jump={jump} onEvidence={handlers.provider} />
      <div aria-live="polite" aria-atomic="true">{evidence?.owner === 'provider' && preview}</div>
    </details>}
    {review}
  </div>
}
