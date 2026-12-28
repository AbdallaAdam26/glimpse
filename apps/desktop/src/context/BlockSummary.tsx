import type { BlockContext } from '../editor/blockContext'

type Props = { hint?: BlockContext['summary']; summary: BlockContext['summary']; open: () => void }

export function BlockSummary({ summary, hint, open }: Props) {
  const title = summary && hint ? summary.text + ' Trade-off on line ' + hint.line + ': ' + hint.text : summary?.text
  return <div className="block-summary">
    {summary && <button type="button" className="action" aria-controls="context" aria-keyshortcuts="F8"
      data-tradeoff={hint && 'true'} aria-label={title + ' Open Context'} title={title} onClick={open}>
      <span>{summary.text}</span><kbd>F8</kbd>
    </button>}
  </div>
}
