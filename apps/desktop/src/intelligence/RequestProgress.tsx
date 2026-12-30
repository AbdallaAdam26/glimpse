import { useEffect, useState } from 'react'

export function RequestProgress() {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const start = performance.now()
    const timer = window.setInterval(() => setElapsed(Math.floor((performance.now() - start) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [])

  return <span>
    <span role="status">Requesting explanation…</span>
    {elapsed >= 5 && <span aria-hidden="true" className="go-elapsed"> {elapsed}s</span>}
  </span>
}
