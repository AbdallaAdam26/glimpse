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
    const resize = () => document.activeElement === button ? place() : clear()
    place()
    window.addEventListener('resize', resize)
    window.addEventListener('blur', clear)
    document.addEventListener('focusin', clear, true)
    return () => {
      window.removeEventListener('resize', resize)
      window.removeEventListener('blur', clear)
      document.removeEventListener('focusin', clear, true)
    }
  }, [button])

  function show(event: FocusEvent | PointerEvent) {
    if ('pointerType' in event && event.pointerType === 'touch') return
    const target = event.target instanceof Element && event.target.closest<HTMLButtonElement>('button[data-hint], button:has(> kbd)')
    if (!('pointerType' in event) && target) {
      const from = event.relatedTarget
      if (from instanceof Element && from.closest('dialog')) return clear()
      if (!from && target.getAttribute('aria-controls') === 'reading') return clear()
    }
    setButton(target && !target.disabled ? target : undefined)
  }

  return {
    hint: button && <span ref={tip} className="file-hint" role="tooltip">{button.dataset.hint ?? button.textContent}</span>,
    events: {
      onFocus: show, onBlur: clear, onPointerMove: show, onClickCapture: clear,
      onPointerOut: (event: PointerEvent) => {
        if (event.target instanceof Node && button?.contains(event.target)) clear()
      },
      onKeyDownCapture: (event: KeyboardEvent) => { if (event.key === 'Escape') clear() },
    },
  }
}
