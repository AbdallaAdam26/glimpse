import type { SyntheticEvent } from 'react'

export function revealFirst(event: SyntheticEvent<HTMLElement>) {
  const summary = event.currentTarget
  const group = summary.closest('details')
  if (!group || group.open) return
  requestAnimationFrame(() => {
    if (!group.open || !group.isConnected) return
    const panel = group.closest<HTMLElement>('.relationships-with-callers, .reading-content') ??
      group.closest<HTMLElement>('#context[data-short] .context-views') ??
      group.closest<HTMLElement>('#context section')
    const first = group.querySelector('.source-link, .changed-summaries > :first-child, .tab-widths label') ??
      summary.nextElementSibling
    if (!panel || !first) return
    const bounds = panel.getBoundingClientRect()
    const top = summary.getBoundingClientRect().top - bounds.top
    const clearance = parseFloat(getComputedStyle(group).scrollMarginBottom) || 0
    const bottom = first.getBoundingClientRect().bottom + clearance - bounds.bottom
    if (top < 0) panel.scrollTop += top - 3
    else if (bottom > 0) panel.scrollTop += Math.min(top, bottom + 4)
  })
}
