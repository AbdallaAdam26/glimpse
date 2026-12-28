import type { BlockContext } from '../editor/blockContext'

type Props = {
  imported?: boolean
  expandTradeoffs?: boolean
  summary?: BlockContext['summary']
  insights?: BlockContext['insights']
  jump: (line: number) => void
}

const labels = { behavior: 'Behavior', strength: 'Strength', tradeoff: 'Trade-off' }

export function SourceInsights({ insights = [], summary, jump, imported, expandTradeoffs }: Props) {
  function link(label: string, { text, line }: { text: string; line: number }) {
    return <button key={label + line + text} className="action source-link" onClick={() => jump(line)}
      aria-label={(imported ? 'Imported ' : '') + label + ' · ' + text + ' · line ' + line}>
      <span>{text}</span><small>L{line}</small>
    </button>
  }

  const sentence = summary && link(imported ? 'summary' : 'Block summary', summary)
  if (!insights.length) return sentence ?? null

  function rows(kind: keyof typeof labels) {
    return insights.filter(item => {
      if (item.kind !== kind) return false
      if (kind !== 'behavior' || summary?.line !== item.line) return true
      return summary.text !== item.text && !summary.text.startsWith(item.text.slice(0, -1) + ' and otherwise ')
    }).map(item => link(labels[kind], item))
  }

  const strengths = rows('strength')
  const tradeoffs = rows('tradeoff')

  return <div className="insights" role="group" aria-label={imported ? 'Imported source insights' : 'Source insights'}>
    {sentence}
    {rows('behavior')}
    {strengths.length > 0 && <details>
      <summary>Strengths</summary>
      {strengths}
    </details>}
    {tradeoffs.length > 0 && <details open={expandTradeoffs}>
      <summary>Trade-offs</summary>
      {tradeoffs}
    </details>}
  </div>
}
