import { invoke } from '@tauri-apps/api/core'
import type { attachmentRange } from '../../editor/attachmentRange'

export type Workspace = { id: string; path: string; current: string }
export type Request = { id: string; path: string; relativePath: string }
export type Attachment = { request: Request; text: string; range: NonNullable<ReturnType<typeof attachmentRange>> }

export async function readAttachment(request: Request) {
  const file = await invoke<{ relativePath: string; text: string }>('read_context_attachment', request)
  if (file.relativePath !== request.relativePath || typeof file.text !== 'string' ||
      new TextEncoder().encode(file.text).length > 128 * 1024) {
    throw Error('Expected the selected text file, up to 128 KiB.')
  }
  return file.text
}
