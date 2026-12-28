import { readAttachment, type Attachment } from './attachment'

export class StaleExcerpt extends Error {}

export async function writeExcerpt(source: string, attachment: Attachment, signal: AbortSignal) {
  const data = new Promise<Blob>((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    readAttachment(attachment.request).then(current => {
      if (signal.aborted) return
      if (current !== attachment.text) reject(new StaleExcerpt())
      else resolve(new Blob([source], { type: 'text/plain' }))
    }, () => reject(new StaleExcerpt())).catch(reject)
  })

  async function write() {
    const item = new ClipboardItem({ 'text/plain': data })
    await navigator.clipboard.write([item])
  }

  await Promise.all([data, write()])
}
