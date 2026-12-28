import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

const min = 35
const max = 65
const clamp = (value: number) => Math.max(min, Math.min(max, value))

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

  function drag(event: PointerEvent<HTMLDivElement>) {
    const node = event.currentTarget
    if (!node.hasPointerCapture(event.pointerId)) return
    const bounds = node.parentElement!.getBoundingClientRect()
    const fraction = stacked ? (event.clientY - bounds.top) / bounds.height : (event.clientX - bounds.left) / bounds.width
    change(clamp(Math.round(fraction * 100)))
  }

  function resize(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const step = event.shiftKey ? 1 : 5
    const key = event.key
    if (key === 'Home') change(min)
    else if (key === 'End') change(max)
    else if (key === (stacked ? 'ArrowUp' : 'ArrowLeft')) change(clamp(size - step))
    else if (key === (stacked ? 'ArrowDown' : 'ArrowRight')) change(clamp(size + step))
    else return
    event.preventDefault()
  }

  return <div className="split-handle" ref={handle} tabIndex={0} role="separator" data-reference=""
    aria-label="Resize source and reference" aria-controls="primary-source reference"
    aria-orientation={stacked ? 'horizontal' : 'vertical'} aria-valuenow={size}
    aria-valuemin={min} aria-valuemax={max} aria-valuetext={size + '% source, ' + (100 - size) + '% reference'}
    onKeyDown={resize} onPointerMove={drag} onPointerDown={event => {
      if (!event.isPrimary || event.button !== 0) return
      event.preventDefault()
      event.currentTarget.focus()
      event.currentTarget.setPointerCapture(event.pointerId)
    }} />
}
