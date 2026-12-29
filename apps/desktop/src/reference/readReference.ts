import { invoke } from '@tauri-apps/api/core'
import { ChangedTarget, readDefinition } from '../context/peek'
import { callerCandidate } from '../context/workspace/callerPaths'

type File = { relativePath: string; text: string }
type Selection = { line: number; column: number; query: string }
type Definition = { kind: 'definition'; modulePath: string; viaPath?: string; specifier: string; imported: string }
type CallerSite = { relativePath: string; specifier: string; exported: string; local: string; line: number; column: number }
export type Destination = { relativePath: string } & ({ kind: 'file' } | Definition | (CallerSite & { kind: 'caller' }))
export type Request = { requestId: number; destination: Destination; initial?: Snapshot }
export type Snapshot = { text: string; target?: Selection & { requestId: number } }

export { ChangedTarget }

function checkSize(text: string) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > 512 * 1024) throw Error('Expected a text file up to 512 KiB.')
}

export async function definitionSnapshot(file: File, imported: string, requestId: number, signal: AbortSignal) {
  const { text, relativePath } = file
  checkSize(text)
  const { findExportTarget } = await import('../editor/exports')
  signal.throwIfAborted()
  const match = findExportTarget(text, relativePath, imported)
  if (!match) throw new ChangedTarget()
  return { text, target: { ...match, requestId } }
}

async function readWorkspaceText(id: string, path: string, relativePath: string, signal: AbortSignal) {
  signal.throwIfAborted()
  const file = await invoke<File>('read_workspace_reference', { id, path, relativePath })
  signal.throwIfAborted()
  if (file.relativePath !== relativePath) throw new ChangedTarget()
  checkSize(file.text)
  return file.text
}

export async function readCaller(id: string, path: string, current: string, site: CallerSite, signal: AbortSignal) {
  const { relativePath, specifier } = site
  if (!callerCandidate(current, relativePath, specifier)) throw new ChangedTarget()
  const text = await readWorkspaceText(id, path, relativePath, signal)
  const { hasCallerSite } = await import('../editor/workspaceCallers')
  signal.throwIfAborted()
  if (!hasCallerSite(text, relativePath, site)) throw new ChangedTarget()
  return text
}

export async function readReference(id: string, path: string, current: string,
  { destination, requestId }: Request, signal: AbortSignal): Promise<Snapshot> {
  const { relativePath } = destination
  if (destination.kind === 'definition') {
    const file = await readDefinition({ id, relativePath: current }, path, destination, signal, destination.modulePath)
    signal.throwIfAborted()
    if (file.relativePath !== relativePath || file.viaPath !== destination.viaPath || !file.range) throw new ChangedTarget()
    return definitionSnapshot(file, destination.imported, requestId, signal)
  }
  if (destination.kind === 'file') return { text: await readWorkspaceText(id, path, relativePath, signal) }

  const text = await readCaller(id, path, current, destination, signal)
  const { local, line, column, specifier } = destination
  const verified = await invoke<boolean>('verify_workspace_import', { id, path, relativePath, specifier })
  signal.throwIfAborted()
  if (verified !== true) throw new ChangedTarget()
  return { text, target: { line, column, query: local, requestId } }
}
