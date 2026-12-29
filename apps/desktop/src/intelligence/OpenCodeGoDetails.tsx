import './openCodeGoDetails.css'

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
    <summary onClick={event => event.currentTarget.focus({ preventScroll: true })}>Why OpenCode Go is disabled</summary>
    <p className="go-limit"><strong>Glimpse can’t rule out extra charges.</strong> Go must enforce subscription-only billing on every request.</p>
    <p>When available, manual handoff uses copy and paste. It never enables Go.</p>
    <p className="go-billing">“Use balance” can charge beyond the subscription. Five-hour, weekly and monthly usage figures can’t confirm paid overflow is off.</p>
    <p>There is no live connection. The planned destination is <span className="go-model">qwen3.8-flash</span> at opencode.ai.</p>
    <p><strong>Source.</strong> With workspace consent, Glimpse would send only the selection you review, without adding surrounding files or file metadata.</p>
    <p>Review the selection for sensitive text, including paths or secrets. Local checks can miss it.</p>
    <p><strong>Privacy.</strong> OpenCode lists zero-day retention for this model. Check workspace region and training policy separately.</p>
  </details>
}
