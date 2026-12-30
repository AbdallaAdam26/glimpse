import { revealFirst } from '../revealFirst'
import { useReaderPreferences } from '../useReaderSettings'
import type { Row } from '../editor/blockDifference'

type Jump = (line: number) => void

export function ChangedSentence({ row, jump }: { row: { text: string; line: number; kind?: Row['kind'] }; jump?: Jump }) {
  const baseline = useReaderPreferences().sample ? 'Original' : 'Saved'
  const label = row.kind === 'strength' ? 'Strength' : row.kind === 'tradeoff' ? 'Trade-off' : ''
  const content = <>
    <small>{jump ? 'Current' : baseline} · {label && label + ' · '}L{row.line}</small>
    <span>{row.text}</span>
  </>
  return jump ? <button className="action" onClick={() => jump(row.line)}
    aria-label={'Current ' + (label.toLowerCase() || 'summary') + ' · ' + row.text + ' · line ' + row.line}>
    {content}
  </button> : <div>{content}</div>
}

export function ChangedInsights({ added, removed, jump }: { added: Row[]; removed: Row[]; jump: Jump }) {
  return <details className="changed-insights">
    <summary onClick={revealFirst}>Strengths and trade-offs ({added.length + removed.length})</summary>
    <div className="changed-summaries">
      {removed.map((row, index) => <ChangedSentence key={'saved-' + index} row={row} />)}
      {added.map((row, index) => <ChangedSentence key={'current-' + index} row={row} jump={jump} />)}
    </div>
  </details>
}
