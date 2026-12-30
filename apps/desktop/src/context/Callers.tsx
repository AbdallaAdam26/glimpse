import { revealFirst } from '../revealFirst'
import type { BlockContext } from '../editor/blockContext'

type Props = {
  block: BlockContext
  follow: (target: number, origin: number) => void
}

export function Callers({ block, follow }: Props) {
  if (!block.callers?.length) return null

  return <details className="callers">
    <summary onClick={revealFirst}>Callers in this file ({block.callers.length})</summary>
    {block.callers.map(({ name, line }, index) =>
      <button key={index} className="action source-link" onClick={() => follow(line, block.line)}
        aria-label={'Caller ' + name + ' at line ' + line}>
        <code>{name}</code><small>L{line}</small>
      </button>
    )}
  </details>
}
