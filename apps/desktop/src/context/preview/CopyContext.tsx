import { useLayoutEffect, useRef, useState } from 'react'
import { readAttachment, type Attachment } from './attachment'

export function CopyContext({ source, attachment }: { source: string; attachment?: Attachment }) {
  const active = useRef(true)
  useLayoutEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])
  const [status, setStatus] = useState<'idle' | 'stale' | 'copying' | 'copied' | 'failed' | 'unavailable'>('idle')

  async function copy() {
    if (status === 'copying') return
    try {
      if (!navigator.clipboard?.writeText) {
        setStatus('unavailable')
        return
      }
      setStatus('copying')
      if (attachment) {
        const current = await readAttachment(attachment.request).catch(() => undefined)
        if (!active.current) return
        if (current !== attachment.text) {
          setStatus('stale')
          return
        }
      }
      await navigator.clipboard.writeText(source)
      setStatus('copied')
    } catch {
      setStatus('failed')
    }
  }

  return <>
    <button className="action copy-context" aria-disabled={status === 'copying'}
      onClick={copy}>Copy selected context</button>
    <div role="status">
      {status === 'copying' && 'Copying…'}
      {status === 'copied' && 'Selected source copied.'}
      {status === 'stale' && 'Nothing copied. The attached file changed or is unavailable. Remove it and choose the excerpt again.'}
      {status === 'failed' && 'Clipboard write failed. Check clipboard access or copy the preview manually.'}
      {status === 'unavailable' && 'Clipboard unavailable. Select and copy the preview manually.'}
    </div>
  </>
}
