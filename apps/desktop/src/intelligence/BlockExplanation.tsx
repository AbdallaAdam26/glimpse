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
  expandTradeoffs?: boolean
  dirty?: boolean
  workspace?: AccessWorkspace
  resolve?: ResolveExplanation
}

export function BlockExplanation(props: BlockExplanationProps) {
  const { block, jump, expandTradeoffs, workspace } = props
  const explanation = useExplanation(props)
  const { evidence, onEvidence } = useEvidence(props)
  if (!block) return null

  const supported = (row: { text: string; line: number }) => {
    return row.text.trim() && Number.isSafeInteger(row.line) && row.line >= 1 &&
      row.line >= block.line && row.line <= block.endLine
  }

  const summary = block.summary && supported(block.summary) ? block.summary : undefined
  const insights = block.insights?.filter(supported)
  const local = summary || insights?.length
  const review = workspace && <AccessReview id={workspace.id} relativePath={workspace.relativePath}
    path={props.path} block={block} text={props.text} dirty={props.dirty} />
  if (!local && !explanation) return review ?? null
  const range = block.sourceRanges?.find(item => item.kind === 'block')
  const key = JSON.stringify([props.path, block.revision, block.line, block.endLine, block.name, range?.from])

  return <div className="block-explanation" key={key}>
    {!!local && <div role="group" aria-label="Local parser evidence">
      <small>Local parser evidence{block.partial || block.rangesPartial ? ' · Partial' : ''}</small>
      <SourceInsights summary={summary} insights={insights} jump={jump} expandTradeoffs={expandTradeoffs}
        onEvidence={range && !block.partial && !block.rangesPartial ? onEvidence : undefined} />
      <div aria-live="polite" aria-atomic="true">
        {evidence && <div className="explanation-evidence">
          <small>L{evidence.line}</small>
          <code>{evidence.excerpt}</code>
        </div>}
      </div>
    </div>}
    {explanation && <details className="insights">
      <summary>Provider explanation</summary>
      <SourceInsights {...explanation} jump={jump} />
    </details>}
    {review}
  </div>
}
