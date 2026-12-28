import { useLayoutEffect, useRef, useState } from 'react'
import type { Attachment } from './attachment'
import { StaleExcerpt, writeExcerpt } from './writeExcerpt'

export function CopyContext({ source, attachments, disabled }: { source: string; attachments: Attachment[]; disabled: boolean }) {
  const pending = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => pending.current?.abort(), [])
  const [status, setStatus] = useState<'idle' | StaleExcerpt | 'copying' | 'copied' | 'failed' | 'unavailable'>('idle')

  async function copy() {
    if (disabled || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    try {
      const clipboard = navigator.clipboard
      if (attachments.length ? !clipboard?.write || typeof ClipboardItem !== 'function' : !clipboard?.writeText) {
        setStatus('unavailable')
        return
      }
      setStatus('copying')
      if (attachments.length) await writeExcerpt(source, attachments, controller.signal)
      else await clipboard.writeText(source)
      if (!controller.signal.aborted) setStatus('copied')
    } catch (error) {
      if (!controller.signal.aborted) setStatus(error instanceof StaleExcerpt ? error : 'failed')
    } finally {
      controller.abort()
      pending.current = null
    }
  }

  return <>
    <button className="action copy-context" disabled={disabled} aria-disabled={disabled || status === 'copying'}
      onClick={copy}>Copy selected context</button>
    <div role="status">
      {status === 'copying' && 'Copying…'}
      {status === 'copied' && 'Selected source copied.'}
      {status instanceof StaleExcerpt && <>Nothing copied. <bdi>{status.message}</bdi> changed or is unavailable. Remove its excerpt and choose it again.</>}
      {status === 'failed' && 'Clipboard write failed. Check clipboard access or copy the preview manually.'}
      {status === 'unavailable' && 'Clipboard unavailable. Select and copy the preview manually.'}
    </div>
  </>
}
