export function keepFocusVisible(node: HTMLElement | null) {
  if (!node) return
  const revealFocus = () => {
    const active = document.activeElement
    if (!active || !node.contains(active)) return
    const bounds = node.getBoundingClientRect()
    const field = active.getBoundingClientRect()
    const inset = 5
    if (field.top < bounds.top + inset) node.scrollTop -= bounds.top + inset - field.top
    else if (field.bottom > bounds.bottom - inset) node.scrollTop += field.bottom - bounds.bottom + inset
  }
  const observer = new ResizeObserver(revealFocus)
  observer.observe(node)
  node.addEventListener('focusin', revealFocus)
  return () => {
    observer.disconnect()
    node.removeEventListener('focusin', revealFocus)
  }
}
