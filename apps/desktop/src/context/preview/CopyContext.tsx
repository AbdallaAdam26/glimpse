import { useState } from 'react'

export function CopyContext({ source }: { source: string }) {
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'failed' | 'unavailable'>('idle')

  async function copy() {
    if (status === 'copying') return
    try {
      if (!navigator.clipboard?.writeText) {
        setStatus('unavailable')
        return
      }
      setStatus('copying')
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
      {status === 'failed' && 'Clipboard write failed. Check clipboard access or copy the preview manually.'}
      {status === 'unavailable' && 'Clipboard unavailable. Select and copy the preview manually.'}
    </div>
  </>
}
