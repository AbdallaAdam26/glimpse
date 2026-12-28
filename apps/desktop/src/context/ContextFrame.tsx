import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useSplitHandle } from '../useSplitHandle'

type Props = { language: string; close: () => void; restore?: () => void; children: ReactNode }

export function ContextFrame({ language, close, restore, children }: Props) {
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

  const enlarged = !!restore
  useLayoutEffect(() => {
    const focused = document.activeElement
    if (focused && panel.current?.contains(focused)) focused.scrollIntoView({ block: 'nearest' })
  }, [enlarged])

  return <>
    {restore && <div aria-hidden="true" style={{ flex: '0 0 ' + size + 'px' }} />}
    <aside ref={panel} id="context" data-language={language} aria-labelledby="context-title"
      data-short={!enlarged && stacked && size < 180 || undefined} data-expanded={enlarged || undefined}
      style={{ flexBasis: extent ? size : undefined }} onKeyDownCapture={event => {
        if (!restore || event.key !== 'Escape' || event.nativeEvent.isComposing) return
        event.preventDefault()
        event.stopPropagation()
        restore()
      }} onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault()
          close()
        }
      }}>
      {!restore && <div {...handle} aria-label="Resize Context" aria-controls="primary-source context"
        aria-valuetext={extent - size + ' pixels for source, ' + size + ' pixels for Context'} aria-keyshortcuts="Enter"
        aria-description="Use arrow keys to resize. Shift for smaller steps. Enter resets the size."
        title="Drag or use arrow keys to resize Context. Double-click or press Enter to reset." />}
      {children}
    </aside>
  </>
}
