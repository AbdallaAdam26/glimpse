import { invoke } from '@tauri-apps/api/core'
import { workspaceScan } from '../../folders/workspaceScan'
import { callerCandidate } from './callerPaths'
import { importedCalls } from '../../editor/workspaceCallers'
import type { Match, Results } from '../../search/search'

export { namedExport } from '../../editor/workspaceCallers'

export type Target = { id: string; path: string; relativePath: string }
export type Site = Match & { local: string; offset: number; specifier: string; exported: string }
export type Group = { relativePath: string; sites: Site[] }
export type Report = { groups: Group[]; omissions: string[] }

const fileLimit = 24
const budget = 2 * 1024 * 1024
const maxPeek = 512 * 1024
const encoder = new TextEncoder()

function excerpt(row: string, column: number, local: string) {
  const start = column - 1
  if (start < 0 || !row.startsWith(local, start)) return
  const from = Math.max(0, start - 64)
  const to = start + local.length + 96
  const prefix = (from ? '…' : '') + row.slice(from, start).replace(/^[\uDC00-\uDFFF]/, '')
  const suffix = row.slice(start + local.length, to).replace(/[\uD800-\uDBFF]$/, '') + (row.length > to ? '…' : '')
  return { preview: prefix + local + suffix, offset: prefix.length }
}

async function verify(target: Target, relativePath: string, text: string, exported: string,
  omissions: Set<string>, signal: AbortSignal) {
  const { calls, partial } = importedCalls(text, relativePath, exported)
  if (partial) omissions.add('Incomplete parsing')
  const verified = new Map<string, boolean>()
  const rows = calls.length ? text.split(/\r\n?|\n/) : []
  const sites: Site[] = []
  for (const { specifier, local, line, column } of calls) {
    if (!callerCandidate(target.relativePath, relativePath, specifier)) continue
    if (!verified.has(specifier)) {
      let resolves = false
      try {
        resolves = await invoke<boolean>('verify_workspace_import', {
          id: target.id, path: target.path, relativePath, specifier,
        })
      } catch {
        omissions.add('Some imports could not be checked')
      }
      signal.throwIfAborted()
      verified.set(specifier, resolves)
    }
    if (verified.get(specifier) !== true) continue
    const snippet = excerpt(rows[line - 1] ?? '', column, local)
    if (snippet) sites.push({ relativePath, local, line, column, specifier, exported, ...snippet })
    else omissions.add('Source position unavailable')
  }
  return sites
}

export async function scan(target: Target, exported: string, signal: AbortSignal): Promise<Report> {
  const { id } = target
  const args = { id, query: exported, callerFor: target.relativePath }
  const { matches, skipped, truncated } = await workspaceScan<Results>('search_workspace', args, () => !signal.aborted)
  signal.throwIfAborted()
  const omissions = new Set<string>()
  if (truncated) omissions.add('Search limit reached')
  if (skipped) omissions.add(skipped + (skipped === 1 ? ' entry skipped' : ' entries skipped'))
  const paths = new Set(matches.map(match => match.relativePath).filter(path => callerCandidate(target.relativePath, path)))
  const groups: Group[] = []
  let remaining = budget
  let checked = 0
  for (const relativePath of paths) {
    if (checked === fileLimit || remaining < maxPeek) {
      omissions.add(checked === fileLimit ? '24-file limit' : '2 MiB budget')
      break
    }
    if (checked > 0) await new Promise(resolve => setTimeout(resolve, 0))
    signal.throwIfAborted()
    checked++
    try {
      const file = await invoke<{ relativePath: string; text: string }>('peek_workspace_file', { id, relativePath })
      signal.throwIfAborted()
      remaining -= encoder.encode(file.text).length
      if (remaining < 0) {
        omissions.add('2 MiB budget')
        break
      }
      if (file.relativePath !== relativePath) {
        omissions.add('File path changed')
        continue
      }
      const sites = await verify(target, relativePath, file.text, exported, omissions, signal)
      if (sites.length) groups.push({ relativePath, sites })
    } catch {
      signal.throwIfAborted()
      omissions.add('Some files could not be checked')
    }
  }
  return { groups, omissions: [...omissions] }
}
