import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'

const GoSettings = lazy(async () => ({ default: (await import('./intelligence/OpenCodeGoDetails')).GoSettings }))

export function ConnectionSettings() {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (open) trigger.current?.scrollIntoView({ block: 'start' })
  }, [open])
  return <>
    <button ref={trigger} className="action connection-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
      OpenCode Go <span aria-hidden="true">{open ? '−' : '+'}</span>
    </button>
    {open && <Suspense fallback={<p role="status">Loading connection…</p>}><GoSettings /></Suspense>}
  </>
}
