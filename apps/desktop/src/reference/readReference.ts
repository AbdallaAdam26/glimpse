import { invoke } from '@tauri-apps/api/core'
import { relativeSource, validTarget } from '../context/peek'
import { callerCandidate } from '../context/workspace/callerPaths'

type File = { relativePath: string; text: string }
type Selection = { line: number; column: number; query: string }
type Definition = { kind: 'definition'; specifier: string; imported: string }
type Caller = { kind: 'caller'; specifier: string; exported: string; local: string; line: number; column: number }
export type Destination = { relativePath: string } & ({ kind: 'file' } | Definition | Caller)
export type Request = { requestId: number; destination: Destination; initial?: Snapshot }
export type Snapshot = { text: string; target?: Selection & { requestId: number } }

export class ChangedTarget extends Error {}

function checkSize(text: string) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > 512 * 1024) throw Error()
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

export async function readReference(id: string, path: string, current: string,
  { destination, requestId }: Request, signal: AbortSignal): Promise<Snapshot> {
  const { relativePath } = destination
  if (destination.kind === 'definition' && (!relativeSource(path, destination.specifier) ||
      !validTarget(path, current, destination.specifier, relativePath))) throw new ChangedTarget()
  if (destination.kind === 'caller' && !callerCandidate(current, relativePath, destination.specifier)) throw new ChangedTarget()
  const file = destination.kind === 'definition'
    ? await invoke<File>('peek_workspace_import', { id, fromPath: path, specifier: destination.specifier })
    : await invoke<File>('read_workspace_reference', { id, path, relativePath })
  signal.throwIfAborted()
  const { text } = file
  if (file.relativePath !== relativePath) throw new ChangedTarget()
  if (destination.kind === 'definition') return definitionSnapshot(file, destination.imported, requestId, signal)
  checkSize(text)
  if (destination.kind === 'file') return { text }

  const { importedCalls } = await import('../editor/workspaceCallers')
  signal.throwIfAborted()
  const { local, line, column, specifier, exported } = destination
  const { calls } = importedCalls(text, relativePath, exported)
  if (!calls.some(call => call.specifier === specifier && call.local === local &&
      call.line === line && call.column === column)) throw new ChangedTarget()
  const verified = await invoke<boolean>('verify_workspace_import', { id, path, relativePath, specifier })
  signal.throwIfAborted()
  if (verified !== true) throw new ChangedTarget()
  return { text, target: { line, column, query: local, requestId } }
}
