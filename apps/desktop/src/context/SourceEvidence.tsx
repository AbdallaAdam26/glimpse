import type { BlockContext } from '../editor/blockContext'

type Props = {
  facts: BlockContext['facts']
  python: boolean
  jump: (line: number) => void
  follow: (target: number, origin: number) => void
}

export function SourceEvidence({ facts, python, jump, follow }: Props) {
  if (!facts.length) return null
  return <ol aria-label="Source evidence">
    {facts.map(({ kind, label, line, targetLine }, index) => {
      const prefix = python && kind === 'throw' ? 'raise' : kind
      const keyword = python && (prefix === 'raise' || prefix === 'return' || prefix === 'await')
      const code = keyword && label.startsWith(prefix + ' ') ? label.slice(prefix.length + 1) : label
      const showKind = kind !== 'import' && !(keyword && label === prefix)
      return <li key={index}>
        <button className="action evidence" onClick={() => jump(line)}
          aria-label={(showKind ? prefix + ' ' + code : code) + ', line ' + line}>
          {showKind && <span>{prefix}</span>}<code>{code}</code><small>L{line}</small>
        </button>
        {targetLine !== undefined && <button className="action definition"
          aria-label={'Go to definition of ' + label + ' at line ' + targetLine}
          onClick={() => follow(targetLine, line)}>Definition · L{targetLine}</button>}
      </li>
    })}
  </ol>
}
