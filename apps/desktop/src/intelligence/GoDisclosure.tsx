const billingUrl = 'https://opencode.ai/docs/console/go/#usage-beyond-limits'

export function GoDisclosure({ cli, sending = false }: { cli: boolean; sending?: boolean }) {
  return <>
    <p>OpenCode manages billing. “Use balance” can charge beyond your subscription.</p>
    {cli && <p className="go-archive">OpenCode CLI may keep an archived transcript with your source and the reply.</p>}
    <details className="go-info" onKeyDown={event => {
      if (event.key !== 'Escape' || !event.currentTarget.open) return
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.open = false
      event.currentTarget.querySelector('summary')?.focus()
    }}>
      <summary>{sending ? 'Request' : 'Connection'} details &amp; billing controls</summary>
      {sending && <p>OpenCode receives the selected source, instructions, request ID, revision and UTF-16 offsets. Glimpse adds no filenames or paths.</p>}
      <p>{cli ? 'The CLI uses its existing sign-in. Glimpse checks local availability only. Access and remaining usage are unverified.'
        : 'OpenCode checks model permission when you send. A successful connection does not guarantee included usage.'}</p>
      <p>OpenCode lists zero-day retention for qwen3.8-flash. Check workspace region and training policy.{cli && ' Local CLI archives are separate.'}</p>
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
    </details>
  </>
}
