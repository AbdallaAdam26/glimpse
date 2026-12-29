import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'
import { callSite } from './callSite'
import { digestEvidence } from './digestEvidence'

export type DigestCall = { name: string, line: number, offset: number, targetLine: number, targetOffset?: number }

export function digestCalls(doc: Text, block: BlockContext, declaration: number) {
  const calls: DigestCall[] = []
  const locate = digestEvidence(doc, block, declaration)
  if (!locate || block.facts.length > 32) return { calls, partial: true }
  let partial = false
  for (const fact of block.facts) {
    const { line, targetLine } = fact
    if (fact.kind !== 'call' || targetLine === undefined) continue
    const site = callSite(fact)
    const offset = locate(line, site)
    const name = site && offset !== undefined ? doc.sliceString(offset, site.to) : fact.label
    if (offset === undefined || !Number.isSafeInteger(targetLine) || targetLine < 1 || targetLine > doc.lines ||
        name.length > 100 || !/^(?:r#)?[$_\p{ID_Start}][$\p{ID_Continue}]*$/u.test(name)) {
      partial = true
      continue
    }
    if (calls.some(call => call.line === line && call.name === name && call.targetLine === targetLine)) continue
    if (calls.length === 12) {
      partial = true
      break
    }
    const call: DigestCall = { name, line, offset, targetLine }
    const target = site?.targetOffset
    if (target !== undefined && Number.isSafeInteger(target)) {
      const row = doc.line(targetLine)
      if (target >= row.from && target < row.to) call.targetOffset = target
    }
    calls.push(call)
  }
  return { calls, partial }
}
