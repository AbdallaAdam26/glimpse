export function OpenCodeGoDetails() {
  return <details className="go-details" onKeyDown={event => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing || !event.currentTarget.open) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.open = false
    event.currentTarget.querySelector('summary')?.focus()
  }}>
    <summary>Why OpenCode Go is disabled</summary>
    <p>“Use balance” can charge for usage beyond the subscription. Five-hour, weekly and monthly meters cannot reserve allowance or confirm that paid overflow is off.</p>
    <p>There is no live connection. The planned destination is <strong>qwen3.8-flash</strong> at <strong>opencode.ai</strong>.</p>
    <p>With workspace consent, Glimpse would send only the selection you review, without adding surrounding files or file metadata.</p>
    <p>Review the selection for sensitive text, including paths or secrets. Local checks can miss it.</p>
    <p>OpenCode lists zero-day retention for this model. Workspace region and training policy require separate review.</p>
  </details>
}
