import { useRef, type KeyboardEvent, type PointerEvent } from 'react'

/** A divider that can be dragged, moved with the arrow keys, or double-clicked to go back to its first place. */
export function Resizer({ label, value, initial, range, side, onChange }: {
  label: string; value: number; initial: number; range: readonly [number, number]; side: 'left' | 'right' | 'below'; onChange: (value: number) => void
}) {
  const start = useRef<{ at: number; value: number } | null>(null)
  const sign = side === 'left' ? 1 : -1
  const upright = side !== 'below'
  const place = (event: PointerEvent) => upright ? event.clientX : event.clientY

  function down(event: PointerEvent<HTMLDivElement>) {
    if (event.button) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    start.current = { at: place(event), value }
  }
  function move(event: PointerEvent) {
    if (start.current) onChange(start.current.value + (place(event) - start.current.at) * sign)
  }
  function key(event: KeyboardEvent) {
    const by = event.key === (upright ? 'ArrowLeft' : 'ArrowUp') ? -16 : event.key === (upright ? 'ArrowRight' : 'ArrowDown') ? 16 : 0
    if (!by) return
    event.preventDefault()
    onChange(value + by * sign)
  }
  const stop = () => { start.current = null }
  return <div className={upright ? 'resizer' : 'resizer flat'} role="separator" aria-orientation={upright ? 'vertical' : 'horizontal'} aria-label={label} title="Drag to resize" tabIndex={0}
    aria-valuenow={value} aria-valuemin={range[0]} aria-valuemax={range[1]}
    onPointerDown={down} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onKeyDown={key}
    onDoubleClick={() => onChange(initial)} />
}
