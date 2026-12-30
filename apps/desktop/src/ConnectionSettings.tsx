import { lazy, Suspense, useState } from 'react'

const GoSettings = lazy(async () => ({ default: (await import('./intelligence/OpenCodeGoDetails')).GoSettings }))

export function ConnectionSettings() {
  const [open, setOpen] = useState(false)
  return <>
    <button className="action connection-toggle" aria-expanded={open} onClick={event => {
      const trigger = event.currentTarget
      if (!open) requestAnimationFrame(() => trigger.scrollIntoView({ block: 'start' }))
      setOpen(!open)
    }}>
      OpenCode Go <span aria-hidden="true">{open ? '−' : '+'}</span>
    </button>
    {open && <Suspense fallback={<p role="status">Loading connection…</p>}><GoSettings /></Suspense>}
  </>
}
