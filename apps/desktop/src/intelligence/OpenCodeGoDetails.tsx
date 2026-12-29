export function OpenCodeGoDetails() {
  return <details className="go-details" onToggle={({ currentTarget }) => {
    if (currentTarget.open) currentTarget.scrollIntoView({ block: 'nearest' })
  }} onKeyDown={event => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing || !event.currentTarget.open) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.open = false
    event.currentTarget.querySelector('summary')?.focus()
  }}>
    <summary>Why OpenCode Go is disabled</summary>
    <p><strong>Billing.</strong> “Use balance” can charge beyond the subscription. Five-hour, weekly and monthly limits cannot guarantee that paid overflow is off.</p>
    <p>There is no live connection. The planned destination is <strong>qwen3.8-flash</strong> at <strong>opencode.ai</strong>.</p>
    <p><strong>Source.</strong> With workspace consent, Glimpse would send only the selection you review, without adding surrounding files or file metadata.</p>
    <p>Review the selection for sensitive text, including paths or secrets. Local checks can miss it.</p>
    <p><strong>Privacy.</strong> OpenCode lists zero-day retention for this model. Check workspace region and training policy separately.</p>
  </details>
}
