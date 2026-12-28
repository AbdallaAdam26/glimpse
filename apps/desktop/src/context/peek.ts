import { sourcePath } from '../editor/modulePaths'
import { invoke } from '@tauri-apps/api/core'
import type { BlockContext } from '../editor/blockContext'

export type SymbolImport = NonNullable<BlockContext['imports']>[number]
type Target = { relativePath: string; text: string }

export function relativeSource({ specifier }: SymbolImport) {
  const relative = specifier.replace(/^(?:\.\/|(?:\.\.\/)+)/, '')
  return relative !== specifier && sourcePath(relative)
}

const maxLines = 24
const maxColumns = 240

export async function readDefinition(id: string, fromPath: string, item: SymbolImport, signal: AbortSignal) {
  const { relativePath, text } = await invoke<Target>('peek_workspace_import', {
    id, fromPath, specifier: item.specifier,
  })
  signal.throwIfAborted()
  const { findExport } = await import('../editor/exports')
  signal.throwIfAborted()
  const range = findExport(text, relativePath, item.imported)
  if (!range) return { relativePath }

  const { line, endLine } = range
  const lines = text.split(/\r\n?|\n/).slice(line - 1, Math.min(endLine, line - 1 + maxLines))
  const shortened = lines.some(row => row.length > maxColumns)
  return {
    relativePath,
    excerpt: {
      line, shortened, omitted: endLine - line + 1 - lines.length,
      rows: lines.map(row => row.length <= maxColumns ? row :
        row.slice(0, maxColumns).replace(/[\uD800-\uDBFF]$/, '') + '…'),
    },
  }
}
