import { revealFirst } from '../revealFirst'
import { useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { checkWorkspace, type ReviewWorkspace } from './checkWorkspace'

async function writePrompt(workspace: ReviewWorkspace, prompt: string, signal: AbortSignal) {
  const clipboard = navigator.clipboard
  const verified = checkWorkspace(workspace).then(policy => {
    signal.throwIfAborted()
    if (!policy) throw new Error()
    return prompt
  })
  if (clipboard?.write && typeof ClipboardItem === 'function') {
    const data = verified.then(text => new Blob([text], { type: 'text/plain' }))
    const write = async () => clipboard.write([new ClipboardItem({ 'text/plain': data })])
    await Promise.all([data, write()])
  } else {
    const text = await verified
    signal.throwIfAborted()
    await clipboard.writeText(text)
  }
}

type Props = { workspace: ReviewWorkspace; prompt: string; onCopied: () => void }

export function CopyPrompt({ workspace, prompt, onCopied }: Props) {
  const [allowed, setAllowed] = useState(false)
  const [status, setStatus] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle')
  const [folded, setFolded] = useState(false)
  const actions = useRef<HTMLDivElement>(null)
  const copying = status === 'copying'
  const pending = useRef<AbortController | null>(null)
  useLayoutEffect(() => () => pending.current?.abort(), [])

  useLayoutEffect(() => {
    const retry = status === 'failed' && actions.current?.contains(document.activeElement)
    if (retry || (allowed && status === 'idle')) actions.current?.scrollIntoView({ block: 'nearest' })
  }, [allowed, status])

  const focusResponse = useEffectEvent(onCopied)
  useLayoutEffect(() => {
    if (folded) focusResponse()
  }, [folded])

  async function copy(button: HTMLButtonElement) {
    if (!allowed || pending.current) return
    button.focus({ preventScroll: true })
    const controller = new AbortController()
    pending.current = controller
    setStatus('copying')
    try {
      await writePrompt(workspace, prompt, controller.signal)
      if (!controller.signal.aborted) {
        setAllowed(false)
        setStatus('copied')
        if (document.activeElement === button) setFolded(true)
      }
    } catch {
      if (!controller.signal.aborted) setStatus('failed')
    } finally {
      pending.current = null
    }
  }

  const preview = <pre tabIndex={0} aria-label="Selection prompt">{prompt}</pre>
  return <>
    {folded ? <details className="copied-prompt" onKeyDown={event => {
      if (event.key !== 'Escape' || event.nativeEvent.isComposing || !event.currentTarget.open) return
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.open = false
      event.currentTarget.querySelector('summary')?.focus()
    }}>
      <summary onClick={event => {
        event.currentTarget.focus({ preventScroll: true })
        revealFirst(event)
      }}>Review copied prompt</summary>
      {preview}
    </details> : preview}
    <label className="handoff-consent">
      <input type="checkbox" checked={allowed} disabled={copying}
        onChange={event => {
          setAllowed(event.target.checked)
          setStatus('idle')
          setFolded(false)
        }} />
      I have permission to share this code.
    </label>
    <div className="handoff-actions" ref={actions}>
      <button className="action" type="button" disabled={!allowed} aria-disabled={copying}
        onClick={event => copy(event.currentTarget)}>Copy prompt</button>
      <span role="status">
        {copying && 'Copying…'}
        {status === 'copied' && 'Prompt copied.'}
        {status === 'failed' && 'Copy failed. Check workspace and clipboard access, then retry.'}
      </span>
    </div>
  </>
}
