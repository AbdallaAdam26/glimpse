import { syntaxTree } from '@codemirror/language'
import { useLayoutEffect, useRef, useState } from 'react'
import type { BlockContext } from '../editor/blockContext'
import { matchesSnapshot } from '../editor/contextSnapshot'
import { isFunction } from '../editor/enclosing'
import { primaryView } from '../navigation/useBlockCommandCheck'
import { revealFirst } from '../revealFirst'
import { useEvidenceButtons } from './useEvidenceButtons'
import type { ReportLine } from './useEvidenceLine'

// Only use parser-delimited parameters from the same revision as the active block.
// Splitting a signature on commas breaks destructuring, generics and defaults.
function parameters(root: HTMLElement | null, path: string, block: BlockContext) {
  const state = primaryView(root)?.state
  const range = block.sourceRanges?.find(item => item.kind === 'block')
  if (!state || !range || !matchesSnapshot(block, path, state.doc, true)) return
  const { doc } = state
  const end = Math.min(range.to, range.from + block.signature.length)
  let result: string | undefined
  syntaxTree(state).iterate({ from: range.from, to: end, enter(ref) {
    if (result || ref.from >= end) return false
    if (ref.from < range.from || ref.to > range.to) return
    const fn = ref.node
    if (!isFunction(fn) && ref.name !== 'FunctionDefinition' && ref.name !== 'FunctionItem') return
    const list = fn.getChild('ParamList')
    if (list && list.to <= end && list.firstChild?.name === '(' && list.lastChild?.name === ')') {
      result = doc.sliceString(list.from + 1, list.to - 1).trim() || 'None'
    } else if (ref.name === 'ArrowFunction' && fn.firstChild?.name === 'VariableDefinition') {
      result = doc.sliceString(fn.firstChild.from, fn.firstChild.to)
    }
    return false
  } })
  return result
}

type Props = {
  block: BlockContext
  path: string
  onEvidenceLine: ReportLine
  jump: (line: number) => void
  follow: (line: number, origin: number, offset?: number) => void
}

export function FunctionDetails({ path, block, onEvidenceLine, jump, follow }: Props) {
  const root = useRef<HTMLDivElement>(null)
  const [params, setParams] = useState<string>()
  const link = useEvidenceButtons(onEvidenceLine)
  useLayoutEffect(() => {
    setParams(parameters(root.current?.closest('.workspace') ?? null, path, block))
  }, [path, block])
  return <div className="function-details" ref={root}>
    {params && <details className="insights">
      <summary onClick={revealFirst}>Parameters</summary>
      <button className="action source-link" {...link(block.line, () => jump(block.line))}>
        <code>{params}</code><small>L{block.line}</small>
      </button>
    </details>}
    {(['return', 'call'] as const).map(kind => {
      const facts = block.facts.filter(item => item.kind === kind)
      if (!facts.length) return null
      return <details key={kind} className="insights">
        <summary onClick={revealFirst}>{kind === 'return' ? 'Returns' : 'Calls'} ({facts.length})</summary>
        {facts.map(({ label, line, targetLine, targetOffset }, index) => <button key={index}
          className="action source-link" title={targetLine ? 'Follow definition' : 'Show source'}
          {...link(line, () => targetLine ? follow(targetLine, line, targetOffset) : jump(line))}>
          <code>{label}</code><small>{targetLine ? '↗ L' + targetLine : 'L' + line}</small>
        </button>)}
      </details>
    })}
  </div>
}
