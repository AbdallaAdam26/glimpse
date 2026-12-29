import { useReaderPreferences } from '../useReaderSettings'
import type { BlockContext } from '../editor/blockContext'
import './changes.css'

type Props = { facts: BlockContext['facts']; jump?: (line: number) => void }
const limit = 6

export function ChangedEvidence({ facts, jump }: Props) {
  const baseline = useReaderPreferences().sample ? 'Original' : 'Saved'
  if (!facts.length) return null
  const title = jump ? 'Added · Current' : 'Removed · ' + baseline
  return <div className="changed-evidence">
    <h3>{title} · {facts.length}</h3>
    <ol aria-label={title}>
      {facts.slice(0, limit).map(({ kind, label, line }, index) => {
        const prefix = kind === 'call' || kind === 'guard' ? kind + ' ' : ''
        const row = <>
          <code>{prefix && <span>{prefix}</span>}{label}</code>
          <small>{jump ? 'L' : baseline + ' L'}{line}</small>
        </>
        return <li key={index}>{jump
          ? <button className="action source-link" onClick={() => jump(line)}
              aria-label={'Added ' + prefix + label + ', current line ' + line}>{row}</button>
          : <div className="source-link">{row}</div>}
        </li>
      })}
    </ol>
    {facts.length > limit && <div className="omitted">{facts.length - limit} more omitted</div>}
  </div>
}
