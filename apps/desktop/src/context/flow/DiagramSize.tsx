import { useLayoutEffect, useRef } from 'react'

type Props = { enlarged: boolean; toggle: () => void }

export function DiagramSize({ enlarged, toggle }: Props) {
  const button = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const panel = button.current?.closest('#context')
    if (!panel) return
    const observer = new ResizeObserver(() => {
      const focused = document.activeElement
      if (!focused || !panel.contains(focused)) return
      const viewport = focused.closest(panel.hasAttribute('data-short') ? '.context-views' : '.context-views > *')
      if (!viewport) return
      const bounds = viewport.getBoundingClientRect()
      const rect = focused.getBoundingClientRect()
      const above = rect.top - bounds.top - 4
      const below = rect.bottom - bounds.bottom + 4
      if (above < 0) viewport.scrollTop += Math.floor(above)
      else if (below > 0) viewport.scrollTop += Math.ceil(below)
    })
    observer.observe(panel)
    return () => observer.disconnect()
  }, [])

  const label = enlarged ? 'Restore diagram size' : 'Expand diagram'
  return <button ref={button} type="button" className="action diagram-size" aria-label={label} title={label}
    onClick={event => {
      event.currentTarget.focus({ preventScroll: true })
      toggle()
    }}>
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor"
      strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={enlarged ? 'M2 6h4V2m4 12v-4h4M6 6 2 2m8 8 4 4' : 'M2 6V2h4m4 12h4v-4M2 2l4 4m4 4 4 4'} />
    </svg>
  </button>
}
