import type { Text } from '@codemirror/state'
import { digestEvidence } from './digestEvidence'
import type { BlockContext } from './blockContext'

export type DigestInsight = {
  kind: 'strength' | 'tradeoff'
  text: string
  line: number
  offset: number
}

export function validInsightText(text: string) {
  return !(text.length > 240 || !text.trim() || /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text))
}

export function digestInsights(doc: Text, block: BlockContext, declaration: number) {
  const insights: DigestInsight[] = []
  const locate = digestEvidence(doc, block, declaration)
  if (!locate) return { insights, partial: true }
  const claims = block.insights ?? []
  let partial = claims.length > 32
  for (const { kind, text, line } of claims.slice(0, 32)) {
    if (kind !== 'strength' && kind !== 'tradeoff') continue
    if (!validInsightText(text)) {
      partial = true
      continue
    }
    if (insights.some(item => item.kind === kind && item.text === text && item.line === line)) continue
    if (insights.length === 4) {
      partial = true
      break
    }
    const offset = locate(line)
    if (offset === undefined) partial = true
    else insights.push({ kind, text, line, offset })
  }
  return { insights, partial }
}
