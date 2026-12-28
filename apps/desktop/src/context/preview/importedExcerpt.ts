import { sourceExtension } from '../../editor/modulePaths'
import { relativeSource, validTarget, type SymbolImport } from '../peek'
import { fetchAttachment, type Attachment, type Workspace } from './attachment'

function matchesPath({ path, current }: Workspace, specifier: string, target: string) {
  if (target === current || !validTarget(path, current, specifier, target)) return false
  if (!sourceExtension.test(path)) return true
  const parts = current.split('/').slice(0, -1)
  for (const segment of specifier.split('/')) {
    if (segment === '..') {
      if (!parts.pop()) return false
    } else if (segment !== '.') parts.push(segment)
  }
  const base = parts.join('/')
  if (sourceExtension.test(specifier)) return target === base
  const stem = target.replace(sourceExtension, '')
  return stem === base || stem === base + '/index'
}

export async function importedExcerpt(workspace: Workspace, item: SymbolImport, signal: AbortSignal): Promise<Attachment | null> {
  const { id, path } = workspace
  const { specifier, imported } = item
  if (!relativeSource(path, specifier)) return null
  const { relativePath, text } = await fetchAttachment({ id, path, specifier })
  if (signal.aborted || !matchesPath(workspace, specifier, relativePath)) return null
  const { importAttachment } = await import('../../editor/importAttachment')
  if (signal.aborted) return null
  const range = importAttachment(text, relativePath, imported)
  return range && { request: { id, path, relativePath, specifier }, text, range }
}
