import { sourceExtension, sourcePath } from '../editor/modulePaths'
import { invoke } from '@tauri-apps/api/core'
import type { WorkspaceFile } from '../search/search'
import type { BlockContext } from '../editor/blockContext'

export type SymbolImport = NonNullable<BlockContext['imports']>[number]
type Target = { relativePath: string; text: string }

export function relativeSource(path: string, specifier: string) {
  if (path.endsWith('.py')) {
    return /^\.[A-Za-z_][A-Za-z0-9_]*$/.test(specifier) && path.split('/').at(-1) !== specifier.slice(1) + '.py'
  }
  if (!sourceExtension.test(path)) return false
  const relative = specifier.replace(/^(?:\.\/|(?:\.\.\/)+)/, '')
  return relative !== specifier && sourcePath(relative)
}

export function validTarget(path: string, current: string, specifier: string, target: unknown): target is string {
  if (typeof target !== 'string' || /[\\:\0]/.test(target) ||
      target.split('/').some(part => !part || part === '.' || part === '..')) return false
  if (!path.endsWith('.py')) return sourceExtension.test(target)
  return target === current.slice(0, current.lastIndexOf('/') + 1) + specifier.slice(1) + '.py'
}

const maxLines = 24
const maxColumns = 240

export async function readDefinition(workspace: Pick<WorkspaceFile, 'id' | 'relativePath'>, fromPath: string,
  item: SymbolImport, signal: AbortSignal, expected?: string) {
  const { id, relativePath: current } = workspace
  if (!relativeSource(fromPath, item.specifier)) throw Error()
  const { relativePath, text } = await invoke<Target>('peek_workspace_import', {
    id, fromPath, specifier: item.specifier,
  })
  signal.throwIfAborted()
  if (expected !== undefined && relativePath !== expected) throw Error()
  if (!validTarget(fromPath, current, item.specifier, relativePath)) throw Error()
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
