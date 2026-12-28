import type { BlockContext } from '../editor/blockContext'

type Props = {
  insights?: BlockContext['insights']
  jump: (line: number) => void
}

const labels = { behavior: 'Behavior', strength: 'Strength', tradeoff: 'Trade-off' }

export function SourceInsights({ insights = [], jump }: Props) {
  if (!insights.length) return null

  function rows(kind: keyof typeof labels) {
    return insights.filter(item => item.kind === kind).map(({ line, text }, index) =>
      <button key={index} className="action source-link" onClick={() => jump(line)}
        aria-label={labels[kind] + ' · ' + text + ' · line ' + line}>
        <span>{text}</span><small>L{line}</small>
      </button>
    )
  }

  const behavior = rows('behavior')
  const strengths = rows('strength')
  const tradeoffs = rows('tradeoff')

  return <div className="insights" role="group" aria-label="Source insights">
    {behavior}
    {strengths.length > 0 && <details>
      <summary>Strengths</summary>
      {strengths}
    </details>}
    {tradeoffs.length > 0 && <details>
      <summary>Trade-offs</summary>
      {tradeoffs}
    </details>}
  </div>
}
