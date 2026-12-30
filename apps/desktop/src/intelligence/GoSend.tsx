import { RequestProgress } from './RequestProgress'
import { useLayoutEffect, useRef, useState } from 'react'
import { GoAnswer } from './GoAnswer'
import type { ReviewWorkspace } from './checkWorkspace'
import type { Explanation } from './explanation'
import type { ReviewedSelection } from './useExplanation'
import { GoDisclosure } from './GoDisclosure'
import { goError, sessionEnded, type GoSession } from './goSession'
import { explainGo } from './goRequest'
import { SourceReview } from './SourceReview'

export type GoReview = {
  selection: ReviewedSelection
  workspace: ReviewWorkspace
  jump: (line: number) => void
}

type Props = GoReview & {
  session: GoSession
  checking: boolean
  busy: (pending: boolean) => void
  expired: (reason: unknown) => void
}

export function GoSend({ session, checking, selection, workspace, jump, busy, expired }: Props) {
  const [approved, setApproved] = useState(false)
  const [state, setState] = useState<'pending' | Explanation | { error: string; retry: boolean; stale?: boolean }>()
  const active = useRef<AbortController | null>(null)
  const submitted = useRef(false)
  const panel = useRef<HTMLDivElement>(null)
  const restore = useRef(false)
  const pending = state === 'pending'
  const error = state && !pending && 'error' in state ? state : undefined

  useLayoutEffect(() => {
    setApproved(false)
    setState(previous => previous && previous !== 'pending' && 'error' in previous && previous.stale ? undefined : previous)
  }, [session])

  useLayoutEffect(() => () => {
    active.current?.abort()
    active.current = null
    busy(false)
  }, [busy])

  useLayoutEffect(() => {
    if (!restore.current) return
    restore.current = false
    const next = panel.current?.querySelector<HTMLElement>('[data-next]')
    next?.focus({ preventScroll: true })
    next?.scrollIntoView({ block: state && state !== 'pending' && 'summary' in state ? 'start' : 'nearest' })
    if (next?.matches('#context[data-short] .go-answer')) {
      next.querySelector('.source-link')?.scrollIntoView({ block: 'nearest' })
    }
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
      const result = await explainGo(workspace, session, selection, controller.signal, () => {
        submitted.current = true
      })
      if (!controller.signal.aborted) setState(result)
    } catch (reason) {
      if (controller.signal.aborted) return
      if (sessionEnded(reason)) return expired(reason)
      setState({
        error: goError(reason),
        stale: reason === 'stale',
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
    <GoAnswer result={state} selection={selection} jump={jump} />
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
    <div className="go-selection"><strong>Review selection</strong><span>L{line}{end !== line && '–' + end}</span></div>
    <SourceReview source={source} line={line} jump={jump} warnings={[]} label="OpenCode Go selection"
      hint="Local checks can miss paths and secrets." />
    <GoDisclosure cli={session.route === 'cli'} sending />
    {pending ? <div className="go-actions go-progress">
      <RequestProgress />
      <button type="button" data-next="" className="action" onClick={cancel}>Cancel</button>
    </div> : <>
      {error && <div role="alert" data-next="" tabIndex={-1}>{error.error}</div>}
      {(!error || error.retry) && <div className="go-approval">
        <label className="go-consent">
          <input type="checkbox" disabled={checking} checked={approved} onChange={event => setApproved(event.currentTarget.checked)} />
          I have workspace permission to send this code and meet privacy and regional requirements.
        </label>
        <button className="action go-primary" type="button" disabled={checking || !approved} onClick={send}>
          {error ? 'Retry' : 'Send selection'}
        </button>
      </div>}
    </>}
  </div>
}
