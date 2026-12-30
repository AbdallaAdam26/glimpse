import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { DiskReview } from '../recovery/useDiskStatus'
import { GoConnect } from './GoConnect'
import { GoSend, type GoReview } from './GoSend'
import { useGoSession } from './useGoSession'
import { GoDisclosure } from './GoDisclosure'
import type { GoSession } from './goSession'
import './openCodeGoDetails.css'
import './goControls.css'

type Props = GoReview & { dirty?: boolean }

export function GoSettings() {
  return <div className="go-settings"><Connection /></div>
}

function Connection({ review }: { review?: Props }) {
  const disk = useContext(DiskReview)
  const { active, operation, error, run, expire, clearError } = useGoSession()
  const [route, setRoute] = useState<GoSession['route']>('direct')
  const [sending, setSending] = useState(false)
  const message = useRef<HTMLDivElement>(null)
  const focus = useRef(false)

  useLayoutEffect(() => {
    if (active) setRoute(active.route)
  }, [active])

  useLayoutEffect(() => {
    if (!focus.current) return
    if (operation) message.current?.focus()
    else {
      focus.current = false
      if (document.activeElement !== message.current) return
      const details = message.current?.closest('.go-details')
      details?.querySelector(error ? '.go-actions' : 'summary')?.scrollIntoView({ block: 'start' })
    }
  }, [operation, error])

  useLayoutEffect(() => {
    if (review || operation) return
    const settings = message.current?.closest('.go-settings')
    if (!settings) return
    const reveal = () => settings.scrollIntoView({ block: 'start' })
    const frame = requestAnimationFrame(reveal)
    const resize = () => {
      if (settings.querySelector('.go-routes:focus-within') || settings.previousElementSibling === document.activeElement) reveal()
    }
    window.addEventListener('resize', resize)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
    }
  }, [review, operation, active, route])

  const checking = disk?.baseline === 'checking'
  const blocked = !review ? undefined : review.selection.warnings().length ? 'Sensitive text flagged. Sending is blocked.'
    : review.dirty !== false ? 'Save this file before sending a selection.'
    : disk?.path !== review.workspace.path || disk.busy || (!checking && disk.baseline !== 'unchanged')
      ? 'Check the file on disk before sending. Reopen review after resolving changes.' : undefined

  return <div className="go-session" role="region" aria-label="OpenCode Go session">
    <div className="go-destination"><strong>qwen3.8-flash</strong> · opencode.ai{active && (active.route === 'cli' ? ' · Local CLI' : ' · Direct API')}</div>
    <div className="go-actions" data-ready={!!active && !operation}>
      <div ref={message} role="status" tabIndex={-1}>{operation ? operation + '…'
        : active ? active.route === 'cli' ? 'CLI available' : 'Connected' : active === null ? 'Not connected' : 'Session unknown'}</div>
      {!operation && <button className="action" type="button" disabled={sending} title="Check this app session locally" onClick={() => {
        focus.current = true
        void run('Checking session')
      }}>Check session</button>}
      {(operation === 'Connecting' || (!operation && active !== null)) &&
        <button className="action" type="button" onClick={() => {
          focus.current = true
          void run('Disconnecting')
        }}>{operation === 'Connecting' ? 'Cancel connection' : 'Disconnect'}</button>}
    </div>
    {error && <div role="alert">{error}</div>}
    {!operation && active === null && <GoConnect route={route} choose={next => {
      setRoute(next)
      clearError()
    }} connect={input => {
      focus.current = true
      void run('Connecting', input)
    }} />}
    {active && !review && <>
      <p>{active.route === 'cli' ? 'OpenCode checks access when you send.' : 'The Console key lasts for this app session.'}</p>
      <p>To send a saved workspace block, use <kbd>F8</kbd> → Review AI access.</p>
      <GoDisclosure cli={active.route === 'cli'} />
    </>}
    {active && review && (blocked ? <p>{blocked}</p> : <GoSend {...review} key={active.route + active.sessionId}
      checking={checking || !!operation} session={active} busy={setSending}
      expired={reason => {
        expire(reason)
        message.current?.focus()
      }} />)}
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
    {open && <Connection review={props} />}
  </details>
}
