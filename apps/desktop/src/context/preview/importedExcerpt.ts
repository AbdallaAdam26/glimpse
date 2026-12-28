import { matchesScriptPath } from '../scriptPath'
import { sourceExtension } from '../../editor/modulePaths'
import { relativeSource, validTarget, type SymbolImport } from '../peek'
import { fetchAttachment, type Attachment, type Workspace } from './attachment'

function matchesPath({ path, current }: Workspace, specifier: string, target: string) {
  if (target === current || !validTarget(path, current, specifier, target)) return false
  if (!sourceExtension.test(path)) return true
  return matchesScriptPath(current, specifier, target)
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
