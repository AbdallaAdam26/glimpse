import { useMemo } from 'react'
import type { WorkspaceFile } from '../search/search'
import { readDefinition, type SymbolImport } from './peek'

function excerpt(text: string, line: number, endLine: number) {
  const last = Math.min(endLine, line + 6)
  let from = 0
  let to = text.length
  let row = 1
  for (const separator of text.matchAll(/\r\n?|\n/g)) {
    if (row === last) {
      to = separator.index
      break
    }
    if (row < line) from = separator.index + separator[0].length
    row++
  }
  let end = Math.min(to, from + 480)
  if (end < to && /[\r\uD800-\uDBFF]/.test(text[end - 1])) end--
  return { source: text.slice(from, end), truncated: last < endLine || end < to }
}

export function useImportPeek(workspace: WorkspaceFile | undefined, path: string) {
  const { id, relativePath } = workspace ?? {}
  return useMemo(() => {
    if (!id || !relativePath) return
    return async (item: SymbolImport, signal: AbortSignal) => {
      try {
        const result = await readDefinition({ id, relativePath }, path, item, signal)
        if (!result.range || signal.aborted) return null
        const { line, endLine } = result.range
        return { relativePath: result.relativePath, line, ...excerpt(result.text, line, endLine) }
      } catch {
        return null
      }
    }
  }, [id, relativePath, path])
}
