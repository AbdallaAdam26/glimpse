import { useId, useLayoutEffect, useRef, useState } from 'react'
import { FileIcon } from '../navigation/FileIcon'
import { SourceInsights } from '../context/SourceInsights'
import type { ReviewWorkspace } from './checkWorkspace'
import { CopyPrompt } from './CopyPrompt'
import type { Explanation } from './explanation'
import { handoffResponse, responseLimit, sizeError } from './handoffResponse'
import { handoffPrompt } from './handoffPrompt'
import type { ReviewedSelection } from './useExplanation'
import './manualHandoff.css'

type Props = {
  selection: ReviewedSelection
  workspace: ReviewWorkspace
  jump: (line: number) => void
}

export function ManualHandoff(props: Props) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    if (open) trigger.current?.scrollIntoView({ block: 'start' })
  }, [open])

  return <details className="manual-handoff" open={open} onKeyDown={event => {
    if (!open || event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    event.stopPropagation()
    setOpen(false)
    trigger.current?.focus()
  }}>
    <summary ref={trigger} onClick={event => {
      event.preventDefault()
      event.currentTarget.focus({ preventScroll: true })
      setOpen(!open)
    }}>{open ? 'Cancel handoff' : 'Preview AI prompt'}</summary>
    {open && <div role="region" aria-label="Manual AI handoff"><Session {...props} /></div>}
  </details>
}

function Session({ selection, workspace, jump }: Props) {
  const [{ target, prompt }] = useState(() => handoffPrompt(selection))
  const errorId = useId()
  const [response, setResponse] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState<Explanation>()
  const output = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const alert = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (error) alert.current?.scrollIntoView({ block: 'end' })
  }, [error])

  useLayoutEffect(() => {
    if (result) output.current?.focus()
  }, [result])

  const canCheck = !!response.trim() && error !== sizeError

  function validate() {
    if (!canCheck) return
    const answer = handoffResponse(response, target, selection)
    if (typeof answer === 'string') {
      setError(answer)
      input.current?.focus()
      return
    }
    setResponse('')
    setResult(answer)
  }

  if (result) return <div className="review-answer" ref={output} tabIndex={-1} role="group" aria-label="Pasted explanation">
    <strong><FileIcon name="outline" />Pasted explanation</strong>
    <SourceInsights {...result} jump={jump} />
    <div className="answer-hint">Source ranges checked. Verify the claims against the code.</div>
  </div>

  return <>
    <strong>Manual AI handoff</strong>
    <div>Glimpse sends nothing. Copy to a trusted tool and paste its JSON below.</div>
    <CopyPrompt workspace={workspace} prompt={prompt} onCopied={() => {
      input.current?.focus({ preventScroll: true })
      input.current?.scrollIntoView({ block: 'end' })
    }} />
    <label className="handoff-response">
      Paste JSON response
      <textarea rows={3} ref={input} spellCheck={false} autoComplete="off" autoCapitalize="off"
        aria-keyshortcuts="Control+Enter Meta+Enter" onKeyDown={event => {
          if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.nativeEvent.isComposing) return
          event.preventDefault()
          event.stopPropagation()
          if (!event.repeat) validate()
        }}
        value={response} aria-describedby={errorId} aria-invalid={!!error} onChange={event => {
          const value = event.target.value
          if (value.length > responseLimit) {
            setError(sizeError)
            return
          }
          setResponse(value)
          setError('')
        }} />
    </label>
    <button type="button" className="action" disabled={!canCheck} onClick={validate}
      title="Check response (Ctrl+Enter or ⌘Enter)">Check response</button>
    <div ref={alert} id={errorId} className="handoff-error" role="alert">{error}</div>
  </>
}
