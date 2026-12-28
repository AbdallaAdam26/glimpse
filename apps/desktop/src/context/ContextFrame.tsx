import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useSplitHandle } from '../useSplitHandle'

type Props = { language: string; close: () => void; children: ReactNode }

export function ContextFrame({ language, close, children }: Props) {
  const panel = useRef<HTMLElement>(null)
  const [layout, setLayout] = useState({ stacked: false, extent: 0 })
  const [sizes, setSizes] = useState<{ width?: number; height?: number }>({})

  useLayoutEffect(() => {
    const workspace = panel.current!.parentElement!
    function measure() {
      const stacked = getComputedStyle(workspace).flexDirection === 'column'
      setLayout({ stacked, extent: stacked ? workspace.clientHeight : workspace.clientWidth })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(workspace)
    return () => observer.disconnect()
  }, [])

  const { stacked, extent } = layout
  const axis = stacked ? 'height' : 'width'
  const largest = Math.floor(extent * (stacked ? 0.46 : 0.5))
  const smallest = stacked ? Math.min(148, Math.floor(extent * 0.35)) : Math.min(largest, 256)
  const initial = stacked ? extent * 0.38 : Math.max(276, Math.min(400, extent * 0.29))
  const size = Math.max(smallest, Math.min(largest, sizes[axis] ?? Math.round(initial)))
  const handle = useSplitHandle({
    stacked, pixels: true, size: extent - size, min: extent - largest, max: extent - smallest,
    change: value => setSizes(previous => ({ ...previous, [axis]: extent - value })),
    reset: () => setSizes({}),
  })

  return <aside ref={panel} id="context" data-language={language} aria-labelledby="context-title"
    data-short={stacked && size < 180 || undefined}
    style={{ flexBasis: extent ? size : undefined }} onKeyDown={event => {
      if (event.key === 'Escape') {
        event.preventDefault()
        close()
      }
    }}>
    <div {...handle} aria-label="Resize Context" aria-controls="primary-source context"
      aria-valuetext={extent - size + ' pixels for source, ' + size + ' pixels for Context'} aria-keyshortcuts="Enter"
      aria-description="Use arrow keys to resize. Shift for smaller steps. Enter resets the size."
      title="Drag or use arrow keys to resize Context. Double-click or press Enter to reset." />
    {children}
  </aside>
}
