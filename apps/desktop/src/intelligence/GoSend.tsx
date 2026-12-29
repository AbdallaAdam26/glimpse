import { useLayoutEffect, useRef, useState } from 'react'
import { SourceInsights } from '../context/SourceInsights'
import type { ReviewWorkspace } from './checkWorkspace'
import type { Explanation } from './explanation'
import type { ReviewedSelection } from './useExplanation'
import { GoBilling } from './GoConnect'
import { goError } from './goSession'
import { explainGo } from './goRequest'
import { SourceReview } from './SourceReview'

export type GoReview = {
  selection: ReviewedSelection
  workspace: ReviewWorkspace
  jump: (line: number) => void
}

type Props = GoReview & {
  sessionId: string
  checking: boolean
  busy: (pending: boolean) => void
  expired: (reason: 'disconnected' | 'invalid_key') => void
}

export function GoSend({ sessionId, checking, selection, workspace, jump, busy, expired }: Props) {
  const [approved, setApproved] = useState(false)
  const [state, setState] = useState<'pending' | Explanation | { error: string; retry: boolean }>()
  const active = useRef<AbortController | null>(null)
  const submitted = useRef(false)
  const panel = useRef<HTMLDivElement>(null)
  const restore = useRef(false)
  const pending = state === 'pending'
  const error = state && !pending && 'error' in state ? state : undefined

  useLayoutEffect(() => () => {
    active.current?.abort()
    active.current = null
    busy(false)
  }, [busy])

  useLayoutEffect(() => {
    if (!restore.current) return
    restore.current = false
    const next = panel.current?.querySelector<HTMLElement>('[data-next]')
    next?.focus()
    next?.scrollIntoView({ block: 'nearest' })
  }, [state])

  function cancel() {
    if (!active.current) return
    active.current.abort()
    active.current = null
    busy(false)
    restore.current = true
    setState({ error: submitted.current ? 'Cancelled. A request already sent may still be billed.'
      : 'Cancelled before sending.', retry: true })
  }

  async function send() {
    if (checking || active.current || !approved) return
    submitted.current = false
    const controller = new AbortController()
    active.current = controller
    setApproved(false)
    busy(true)
    restore.current = true
    setState('pending')
    try {
      const result = await explainGo(workspace, sessionId, selection, controller.signal, () => {
        submitted.current = true
      })
      if (!controller.signal.aborted) setState(result)
    } catch (reason) {
      if (controller.signal.aborted) return
      if (reason === 'disconnected' || reason === 'invalid_key') return expired(reason)
      setState({
        error: goError(reason),
        retry: typeof reason !== 'string' || !['limit', 'stale', 'invalid_selection'].includes(reason),
      })
    } finally {
      if (active.current === controller) {
        active.current = null
        restore.current = !!panel.current?.contains(document.activeElement)
        busy(false)
      }
    }
  }

  if (state && !pending && 'summary' in state) return <div ref={panel}>
    <div role="group" aria-label="OpenCode Go explanation" tabIndex={-1} data-next="">
      <strong>OpenCode Go explanation</strong>
      <div>Source ranges checked. Verify the claims against the code.</div>
      <SourceInsights {...state} jump={jump} />
    </div>
  </div>

  const { line, source } = selection
  const end = line + source.split('\n').length - 1
  return <div ref={panel} className="go-send" onKeyDown={event => {
    if (pending && event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      cancel()
    }
  }}>
    <strong>Review selection · L{line}{end !== line && '–' + end}</strong>
    <SourceReview source={source} line={line} jump={jump} warnings={[]} label="OpenCode Go selection" />
    <p><span className="go-model">qwen3.8-flash</span> at opencode.ai receives the selected source, instructions, request ID, revision and UTF-16 offsets. Glimpse adds no filenames or paths. Check the source for paths and secrets.</p>
    <GoBilling />
    {pending ? <div className="go-actions">
      <span role="status">Requesting explanation…</span>
      <button type="button" data-next="" className="action" onClick={cancel}>Cancel</button>
    </div> : <>
      {error && <div role="alert" data-next="" tabIndex={-1}>{error.error}</div>}
      {(!error || error.retry) && <>
        <label className="go-consent">
          <input type="checkbox" disabled={checking} checked={approved} onChange={event => setApproved(event.currentTarget.checked)} />
          I have workspace permission and confirm that sending this selection to OpenCode Go meets privacy and regional requirements.
        </label>
        <button className="action" type="button" disabled={checking || !approved} onClick={send}>
          {error ? 'Retry' : 'Send selection'}
        </button>
      </>}
    </>}
  </div>
}
