import type { BlockContext } from '../editor/blockContext'

type Props = {
  facts: BlockContext['facts']
  language: 'Python' | 'Rust' | 'JavaScript or TypeScript'
  jump: (line: number) => void
  follow: (target: number, origin: number, offset?: number) => void
}

export function SourceEvidence({ facts, language, jump, follow }: Props) {
  if (!facts.length) return null
  const python = language === 'Python'
  const rust = language === 'Rust'
  return <ol aria-label="Source evidence">
    {facts.map(({ kind, label, line, targetLine, targetOffset }, index) => {
      const prefix = python && kind === 'throw' ? 'raise' : kind
      const keyword = (python && (prefix === 'raise' || prefix === 'await')) || ((python || rust) && prefix === 'return')
      const code = keyword && label.startsWith(prefix + ' ') ? label.slice(prefix.length + 1) : label
      const showKind = kind !== 'import' && !(rust && kind === 'await') && !(keyword && label === prefix)
      return <li key={index}>
        <button className="action evidence" onClick={() => jump(line)}
          aria-label={(showKind ? prefix + ' ' + code : code) + ', line ' + line}>
          {showKind && <span>{prefix}</span>}<code>{code}</code><small>L{line}</small>
        </button>
        {targetLine !== undefined && <button className="action definition"
          aria-label={'Go to definition of ' + label + ' at line ' + targetLine}
          onClick={() => follow(targetLine, line, targetOffset)}>Definition · L{targetLine}</button>}
      </li>
    })}
  </ol>
}
