import { useLayoutEffect, useRef, useState } from 'react'
import { useSplitHandle } from '../useSplitHandle'

export function SplitHandle({ size, change }: { size: number; change: (size: number) => void }) {
  const handle = useRef<HTMLDivElement>(null)
  const [stacked, setStacked] = useState(false)

  useLayoutEffect(() => {
    const parent = handle.current!.parentElement!
    const measure = () => setStacked(parent.clientWidth <= 760)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(parent)
    return () => observer.disconnect()
  }, [])

  const props = useSplitHandle({ stacked, size, change, min: 35, max: 65 })
  return <div {...props} ref={handle} data-reference=""
    aria-label="Resize source and reference" aria-controls="primary-source reference"
    aria-valuetext={size + '% source, ' + (100 - size) + '% reference'} />
}
