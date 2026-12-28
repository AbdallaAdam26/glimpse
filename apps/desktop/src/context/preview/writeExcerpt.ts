import { readAttachment, type Attachment } from './attachment'

export class StaleExcerpt extends Error {}

export async function writeExcerpt(source: string, attachments: Attachment[], signal: AbortSignal) {
  async function verify() {
    for (const { request, text } of attachments) {
      signal.throwIfAborted()
      const current = await readAttachment(request).catch(() => null)
      if (current !== text) throw new StaleExcerpt(request.relativePath)
    }
    signal.throwIfAborted()
    return new Blob([source], { type: 'text/plain' })
  }

  const data = new Promise<Blob>((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    verify().then(resolve, reject)
  })

  async function write() {
    const item = new ClipboardItem({ 'text/plain': data })
    await navigator.clipboard.write([item])
  }

  await Promise.all([data, write()])
}
