import { readAttachment, type Attachment } from './attachment'

export class StaleExcerpt extends Error {}

export async function writeExcerpt(source: string, attachments: Attachment[], signal: AbortSignal) {
  const data = new Promise<Blob>((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    Promise.all(attachments.map(async ({ request, text }) => {
      const current = await readAttachment(request).catch(() => null)
      if (current !== text) throw new StaleExcerpt(request.relativePath)
    })).then(() => {
      if (!signal.aborted) resolve(new Blob([source], { type: 'text/plain' }))
    }).catch(reject)
  })

  async function write() {
    const item = new ClipboardItem({ 'text/plain': data })
    await navigator.clipboard.write([item])
  }

  await Promise.all([data, write()])
}
