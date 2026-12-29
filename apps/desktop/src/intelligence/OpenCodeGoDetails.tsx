import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { DiskReview } from '../recovery/useDiskStatus'
import { GoConnect } from './GoConnect'
import { GoSend, type GoReview } from './GoSend'
import { connectionAttempt, disconnect, goError, session } from './goSession'
import './openCodeGoDetails.css'

type Props = GoReview & { dirty?: boolean }
type Operation = 'Checking session' | 'Connecting' | 'Disconnecting'

function Connection(props: Props) {
  const disk = useContext(DiskReview)
  const [sessionId, setSessionId] = useState<string | null>()
  const [operation, setOperation] = useState<Operation>()
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)
  const current = useRef<{ attempt?: ReturnType<typeof connectionAttempt> } | null>(null)
  const message = useRef<HTMLDivElement>(null)
  const focus = useRef(false)

  async function run(op: Operation, key?: string) {
    const cancelling = op === 'Disconnecting' && current.current?.attempt
    if ((current.current && !cancelling) || (sending && op !== 'Disconnecting')) return
    const task = { attempt: op === 'Connecting' ? connectionAttempt() : undefined }
    current.current = task
    setOperation(op)
    setError('')
    setSessionId(undefined)
    try {
      let id: string | null = null
      if (cancelling) await cancelling.cancel()
      else if (op === 'Disconnecting') await disconnect()
      else if (task.attempt && key) id = await task.attempt.connect(key)
      else id = await session()
      if (current.current === task) setSessionId(id)
      else if (task.attempt) await task.attempt.cancel()
    } catch (reason) {
      if (current.current !== task) return
      if (op === 'Connecting' && (reason === 'invalid_key' || reason === 'disconnected')) setSessionId(null)
      setError(op === 'Disconnecting' ? 'Disconnect not confirmed. Check the session before continuing.' : goError(reason))
    } finally {
      if (current.current === task) {
        current.current = null
        setOperation(undefined)
      }
    }
  }

  useLayoutEffect(() => {
    void run('Checking session')
    return () => {
      void current.current?.attempt?.cancel().catch(() => {})
      current.current = null
    }
  }, [])

  useLayoutEffect(() => {
    if (!focus.current) return
    if (operation) message.current?.focus()
    else {
      focus.current = false
      if (document.activeElement === message.current) message.current?.scrollIntoView({ block: 'start' })
    }
  }, [operation])

  const checking = disk?.baseline === 'checking'
  const blocked = props.selection.warnings().length ? 'Sensitive text flagged. Sending is blocked.'
    : props.dirty !== false ? 'Save this file before sending a selection.'
    : disk?.path !== props.workspace.path || disk.busy || (!checking && disk.baseline !== 'unchanged')
      ? 'Check the file on disk before sending. Reopen review after resolving changes.' : undefined

  return <div className="go-session" role="region" aria-label="OpenCode Go session">
    <div className="go-actions">
      <div ref={message} role="status" tabIndex={-1}>{operation ? operation + '…'
        : sessionId ? 'Connected' : sessionId === null ? 'Not connected' : 'Session unknown'}</div>
      {!operation && <button className="action" type="button" disabled={sending} title="Check this app session locally" onClick={() => {
        focus.current = true
        void run('Checking session')
      }}>Check session</button>}
      {(sessionId || operation === 'Connecting' || (!operation && sessionId === undefined)) &&
        <button className="action" type="button" onClick={() => {
          focus.current = true
          void run('Disconnecting')
        }}>{operation === 'Connecting' ? 'Cancel connection' : 'Disconnect'}</button>}
    </div>
    {error && <div role="alert">{error}</div>}
    {sessionId === null && <GoConnect connect={key => {
      focus.current = true
      void run('Connecting', key)
    }} />}
    {sessionId && (blocked ? <p>{blocked}</p> : <GoSend {...props} checking={checking} sessionId={sessionId} busy={setSending}
      expired={reason => {
        setSessionId(null)
        setError(goError(reason))
        message.current?.focus()
      }} />)}
    <p>OpenCode lists zero-day retention for <span className="go-model">qwen3.8-flash.</span> Check workspace region and training policy.</p>
  </div>
}

export function OpenCodeGoDetails(props: Props) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (open) trigger.current?.scrollIntoView({ block: 'start' })
  }, [open])
  return <details className="go-details" open={open} onKeyDown={event => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing || !open) return
    event.preventDefault()
    event.stopPropagation()
    setOpen(false)
    trigger.current?.focus()
  }}>
    <summary ref={trigger} onClick={event => {
      event.preventDefault()
      event.currentTarget.focus({ preventScroll: true })
      setOpen(!open)
    }}>OpenCode Go · {open ? 'Session' : 'Connect or review'}</summary>
    {open && <Connection {...props} />}
  </details>
}
