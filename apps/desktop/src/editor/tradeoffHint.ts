import type { BlockContext } from './blockContext'

export function tradeoffHint(block: BlockContext): { text: string, line: number } | undefined {
  if (!block.summary?.text.trim()) return
  const evidence = block.insights?.find(item =>
    item.kind === 'tradeoff' && item.text.trim() && Number.isSafeInteger(item.line) &&
    item.line >= 1 && item.line >= block.line && item.line <= block.endLine)
  if (evidence) return { text: evidence.text, line: evidence.line }
}
