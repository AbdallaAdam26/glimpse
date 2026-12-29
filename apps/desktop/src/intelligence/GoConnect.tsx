import { useRef, useState } from 'react'
import { validKey } from './goSession'

const billingUrl = 'https://opencode.ai/docs/console/go/#usage-beyond-limits'

export function GoBilling() {
  return <p>OpenCode manages billing. “Use balance” can charge beyond your subscription.{' '}
    <a href={billingUrl} target="_blank" rel="noopener noreferrer">Billing controls</a>
    <textarea className="go-billing-url" aria-label="Billing controls URL" readOnly rows={2} value={billingUrl}
      onFocus={({ currentTarget }) => {
        requestAnimationFrame(() => {
          if (document.activeElement === currentTarget) currentTarget.select()
        })
      }} onMouseDown={event => {
        if (event.button !== 0) return
        event.preventDefault()
        event.currentTarget.focus()
        event.currentTarget.select()
      }} />
  </p>
}

export function GoConnect({ connect }: { connect: (key: string) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [approved, setApproved] = useState(false)
  const [valid, setValid] = useState(false)
  const [invalid, setInvalid] = useState(false)

  function submit() {
    const field = input.current
    if (!approved || !field || !validKey(field.value)) return
    const key = field.value
    field.value = ''
    setApproved(false)
    setValid(false)
    connect(key)
  }

  return <>
    <p>Connect to opencode.ai to check the model catalog and usage. No source is sent when connecting. OpenCode checks model permission when you send.</p>
    <GoBilling />
    <label className="go-key">Console key <span>Session only</span>
      <input ref={input} type="password" autoComplete="off" autoCapitalize="off" spellCheck={false}
        onFocus={event => event.currentTarget.scrollIntoView({ block: 'nearest' })}
        aria-invalid={invalid} onInput={event => {
          const value = event.currentTarget.value
          const allowed = validKey(value)
          setValid(allowed)
          setInvalid(!!value && !allowed)
        }} />
    </label>
    {invalid && <div role="alert">Check the key for spaces or invalid characters.</div>}
    <label className="go-consent">
      <input type="checkbox" checked={approved} onChange={event => setApproved(event.currentTarget.checked)} />
      I understand extra charges may apply.
    </label>
    <button className="action" type="button" disabled={!valid || !approved} onClick={submit}>Connect</button>
  </>
}
