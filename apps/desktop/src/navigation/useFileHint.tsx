import { useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react'
import './fileHint.css'

function hintContent(button: HTMLButtonElement) {
  if (button.dataset.hint && !button.hasAttribute('aria-keyshortcuts')) return button.dataset.hint
  const [label, key, detail] = button.dataset.hint?.split(' · ') ?? []
  if (key) return <>{label} · <kbd>{key}</kbd>{detail && ' · ' + detail}</>
  const shortcut = button.querySelector('kbd')?.textContent
  if (shortcut) return <>{button.textContent?.slice(0, -shortcut.length)}<kbd>{shortcut}</kbd></>
  return label ?? button.textContent
}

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
      const bar = button.closest('.document-bar')
      if (bar && rect.top >= bar.getBoundingClientRect().bottom && rect.right <= 40) {
        node.style.left = rect.right + 7 + 'px'
        node.style.top = rect.top + (rect.height - node.offsetHeight) / 2 + 'px'
        return
      }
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
      if (!from && target.matches('[aria-controls="reading"], .command-entry')) return clear()
    }
    setButton(target && !target.disabled ? target : undefined)
  }

  return {
    hint: button && <span ref={tip} className="file-hint" role="tooltip">{hintContent(button)}</span>,
    events: {
      onFocus: show, onBlur: clear, onPointerMove: show, onClickCapture: clear,
      onPointerOut: (event: PointerEvent) => {
        if (event.target instanceof Node && button?.contains(event.target)) clear()
      },
      onKeyDownCapture: (event: KeyboardEvent) => { if (event.key === 'Escape') clear() },
    },
  }
}
