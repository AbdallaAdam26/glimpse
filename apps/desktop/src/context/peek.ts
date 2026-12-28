import { sourceExtension, sourcePath } from '../editor/modulePaths'
import { invoke } from '@tauri-apps/api/core'
import type { WorkspaceFile } from '../search/search'
import type { BlockContext } from '../editor/blockContext'
import { matchesScriptPath } from './scriptPath'

export type SymbolImport = NonNullable<BlockContext['imports']>[number]
type Target = { relativePath: string; text: string }
export class ChangedTarget extends Error {}

const rustReserved = new Set((
  '_ as async await break const continue crate dyn else enum extern false fn for if impl in let loop match mod ' +
  'move mut pub ref return self Self static struct super trait true type unsafe use where while abstract become ' +
  'box do final gen macro override priv try typeof unsized virtual yield'
).split(' '))

function rustSibling(path: string, specifier: string) {
  const file = path.split(/[\\/]/).at(-1)
  if (file !== 'main.rs' && file !== 'lib.rs' && file !== 'mod.rs') return
  const name = /^self::([A-Za-z_][A-Za-z0-9_]{0,99})$/.exec(specifier)?.[1]
  if (!name || rustReserved.has(name) || file === name + '.rs') return
  return name + '.rs'
}

export function relativeSource(path: string, specifier: string) {
  if (path.endsWith('.rs')) return !!rustSibling(path, specifier)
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
  const folder = current.slice(0, current.lastIndexOf('/') + 1)
  if (path.endsWith('.rs')) {
    const sibling = rustSibling(path, specifier)
    const active = path.replaceAll('\\', '/')
    return !!sibling && (active === current || active.endsWith('/' + current)) && target === folder + sibling
  }
  if (path.endsWith('.py')) return target === folder + specifier.slice(1) + '.py'
  return sourceExtension.test(path) && sourceExtension.test(target)
}

export async function readDefinition(workspace: Pick<WorkspaceFile, 'id' | 'relativePath'>, fromPath: string,
  item: Pick<SymbolImport, 'specifier' | 'imported'>, signal: AbortSignal, expected?: string) {
  signal.throwIfAborted()
  const { id, relativePath: current } = workspace
  const { specifier, imported } = item
  if (!relativeSource(fromPath, specifier)) throw new ChangedTarget()
  const args = { id, fromPath, specifier }
  const file = await invoke<Target>('peek_workspace_import', args)
  signal.throwIfAborted()
  const modulePath = file.relativePath
  if ((expected !== undefined && modulePath !== expected) || !validTarget(fromPath, current, specifier, modulePath)) {
    throw new ChangedTarget()
  }
  const { findExport, namedForward } = await import('../editor/exports')
  signal.throwIfAborted()
  const next = sourceExtension.test(fromPath) && namedForward(file.text, modulePath, imported)
  if (!next) return { ...file, modulePath, range: findExport(file.text, modulePath, imported) }

  if (modulePath === current || !matchesScriptPath(current, specifier, modulePath) || !relativeSource(modulePath, next) ||
      matchesScriptPath(modulePath, next, current) || matchesScriptPath(modulePath, next, modulePath)) {
    throw new ChangedTarget()
  }
  const target = await invoke<Target>('peek_workspace_import', { ...args, reexport: imported })
  signal.throwIfAborted()
  const { relativePath, text } = target
  if (relativePath === current || relativePath === modulePath || !validTarget(modulePath, modulePath, next, relativePath) ||
      !matchesScriptPath(modulePath, next, relativePath)) throw new ChangedTarget()
  const range = findExport(text, relativePath, imported)
  if (!range) throw new ChangedTarget()
  return { relativePath, modulePath, range, text }
}

const maxLines = 24
const maxColumns = 240

export async function readPanelDefinition(...args: Parameters<typeof readDefinition>) {
  const { relativePath, modulePath, range, text } = await readDefinition(...args)
  if (!range) return { relativePath, modulePath }

  const { line, endLine } = range
  const lines = text.split(/\r\n?|\n/).slice(line - 1, Math.min(endLine, line - 1 + maxLines))
  const shortened = new Set(lines.flatMap((row, i) => row.length > maxColumns ? [line + i] : []))
  return {
    relativePath, modulePath,
    excerpt: {
      text, line, shortened, omitted: endLine - line + 1 - lines.length,
      rows: lines.map(row => row.length <= maxColumns ? row :
        row.slice(0, maxColumns).replace(/[\uD800-\uDBFF]$/, '') + '…'),
    },
  }
}
