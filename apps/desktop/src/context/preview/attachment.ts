import { invoke } from '@tauri-apps/api/core'
import type { attachmentRange } from '../../editor/attachmentRange'

export type Workspace = { id: string; path: string; current: string }
export type Request = { id: string; path: string; relativePath: string }
type ImportRequest = { id: string; path: string; specifier: string }
type File = { relativePath: string; text: string }
export type Attachment = {
  request: Request & { specifier?: string }
  text: string
  range: NonNullable<ReturnType<typeof attachmentRange>>
}

export async function fetchAttachment(request: Request | ImportRequest) {
  const command = 'specifier' in request ? 'read_import_attachment' : 'read_context_attachment'
  const file = await invoke<File>(command, request)
  if (typeof file?.relativePath !== 'string' || typeof file.text !== 'string' ||
      new TextEncoder().encode(file.text).length > 128 * 1024) {
    throw Error('Expected a workspace text file up to 128 KiB.')
  }
  return file
}

export async function readAttachment({ id, path, relativePath, specifier }: Attachment['request']) {
  const file = await fetchAttachment(specifier === undefined ? { id, path, relativePath } : { id, path, specifier })
  if (file.relativePath !== relativePath) throw Error('The selected file changed.')
  return file.text
}
