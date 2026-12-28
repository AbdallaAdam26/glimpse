import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import './split.css'

type Options = {
  stacked: boolean
  size: number
  min: number
  max: number
  change: (size: number) => void
  pixels?: boolean
  reset?: () => void
}

export function useSplitHandle({ stacked, size, min, max, change, pixels, reset }: Options) {
  const drag = useRef({ start: 0, size: 0, scale: 1, stacked })
  const clamp = (value: number) => Math.max(min, Math.min(max, value))

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return
    event.preventDefault()
    const node = event.currentTarget
    const parent = node.parentElement!
    const scale = pixels ? 1 : 100 / (stacked ? parent.clientHeight : parent.clientWidth)
    drag.current = { start: stacked ? event.clientY : event.clientX, size, scale, stacked }
    node.focus({ preventScroll: true })
    node.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || stacked !== drag.current.stacked) return
    const delta = (stacked ? event.clientY : event.clientX) - drag.current.start
    change(clamp(Math.round(drag.current.size + delta * drag.current.scale)))
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return
    const step = pixels ? (event.shiftKey ? 4 : 24) : (event.shiftKey ? 1 : 5)
    const key = event.key
    if (key === 'Home') change(min)
    else if (key === 'End') change(max)
    else if (key === (stacked ? 'ArrowUp' : 'ArrowLeft')) change(clamp(size - step))
    else if (key === (stacked ? 'ArrowDown' : 'ArrowRight')) change(clamp(size + step))
    else if (key === 'Enter' && reset) reset()
    else return
    event.preventDefault()
  }

  return {
    className: 'split-handle', tabIndex: 0, role: 'separator',
    'aria-orientation': stacked ? 'horizontal' : 'vertical',
    'aria-valuenow': size, 'aria-valuemin': min, 'aria-valuemax': max,
    onKeyDown, onPointerMove, onPointerDown, onDoubleClick: reset,
  } as const
}
