import { useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react'
import './fileHint.css'

export function useFileHint() {
  const [button, setButton] = useState<HTMLButtonElement>()
  const tip = useRef<HTMLSpanElement>(null)
  const clear = () => setButton(undefined)

  useLayoutEffect(() => {
    const node = tip.current
    if (!button || !node) return
    const place = () => {
      const rect = button.getBoundingClientRect()
      if (!rect.width) return clear()
      const left = rect.left + (rect.width - node.offsetWidth) / 2
      node.style.left = Math.max(6, Math.min(innerWidth - node.offsetWidth - 6, left)) + 'px'
      node.style.top = rect.bottom + 5 + 'px'
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('blur', clear)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('blur', clear)
    }
  }, [button])

  function show(event: FocusEvent | PointerEvent) {
    if ('pointerType' in event && event.pointerType === 'touch') return
    const target = event.target instanceof Element && event.target.closest<HTMLButtonElement>('button[data-hint]')
    if (!('pointerType' in event) && target && target.getAttribute('aria-controls') === 'reading') {
      const from = event.relatedTarget
      if (!from || (from instanceof Element && from.closest('dialog'))) return clear()
    }
    setButton(target && !target.disabled ? target : undefined)
  }

  return {
    hint: button && <span ref={tip} className="file-hint" role="tooltip">{button.dataset.hint}</span>,
    events: {
      onFocus: show, onBlur: clear, onPointerOver: show, onPointerOut: clear, onClickCapture: clear,
      onKeyDownCapture: (event: KeyboardEvent) => { if (event.key === 'Escape') clear() },
    },
  }
}
