import type { Text } from '@codemirror/state'
import type { BlockContext } from './blockContext'

export type DigestInsight = {
  kind: 'strength' | 'tradeoff'
  text: string
  line: number
  offset: number
}

export function digestInsights(doc: Text, block: BlockContext, declaration: number) {
  const insights: DigestInsight[] = []
  const ranges = block.sourceRanges?.filter(range => range.kind === 'block')
  const range = ranges?.[0]
  if (block.partial !== false || block.rangesPartial || !range || ranges.length !== 1 ||
      !Number.isSafeInteger(declaration) || !Number.isSafeInteger(range.from) || !Number.isSafeInteger(range.to) ||
      range.from < 0 || range.to > doc.length || declaration < range.from || declaration >= range.to) {
    return { insights, partial: true }
  }
  const start = doc.lineAt(declaration).number
  const claims = block.insights ?? []
  let partial = claims.length > 32
  for (const { kind, text, line } of claims.slice(0, 32)) {
    if (kind !== 'strength' && kind !== 'tradeoff') continue
    if (!Number.isSafeInteger(line) || line < block.line || line > block.endLine || line < 1 || line > doc.lines ||
        text.length > 240 || !text.trim() || /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(text)) {
      partial = true
      continue
    }
    if (insights.some(item => item.kind === kind && item.text === text && item.line === line)) continue
    if (insights.length === 4) {
      partial = true
      break
    }
    const row = doc.line(line)
    const from = Math.max(row.from, range.from)
    const to = Math.min(row.to, range.to)
    const indent = from < to ? doc.sliceString(from, to).search(/\S/) : -1
    if (indent < 0) {
      partial = true
      continue
    }
    insights.push({ kind, text, line, offset: line === start ? declaration : from + indent })
  }
  return { insights, partial }
}
