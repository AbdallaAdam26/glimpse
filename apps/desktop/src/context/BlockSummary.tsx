import type { BlockContext } from '../editor/blockContext'

type Props = { summary: BlockContext['summary']; open: () => void }

export function BlockSummary({ summary, open }: Props) {
  return <div className="block-summary">
    {summary && <button type="button" className="action" aria-controls="context" aria-keyshortcuts="F8"
      aria-label={summary.text + ' Open Context'} title={summary.text} onClick={open}>
      <span>{summary.text}</span><kbd>F8</kbd>
    </button>}
  </div>
}
