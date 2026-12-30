import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { FileIcon } from './FileIcon'

const narrow = window.matchMedia('(max-width: 336px)')

export function useFileOverflow(disabled: boolean) {
  const trigger = useRef<HTMLButtonElement>(null)
  const group = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(narrow.matches)
  const [expanded, setExpanded] = useState(false)
  const open = compact && expanded && !disabled
  const items = () => Array.from(group.current?.querySelectorAll<HTMLButtonElement>('button:enabled') ?? [])

  useEffect(() => {
    function resize() {
      const focused = document.activeElement
      const returning = group.current?.contains(focused)
      const leaving = focused === trigger.current
      flushSync(() => {
        setExpanded(false)
        setCompact(narrow.matches)
      })
      if (narrow.matches && returning) trigger.current?.focus()
      if (!narrow.matches && leaving) items()[0]?.focus()
    }
    narrow.addEventListener('change', resize)
    return () => narrow.removeEventListener('change', resize)
  }, [])

  useEffect(() => {
    if (disabled) setExpanded(false)
    if (!open) return
    function outside(event: Event) {
      const node = event.target
      if (node instanceof Node && !trigger.current?.contains(node) && !group.current?.contains(node)) setExpanded(false)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside)
    }
  }, [open, disabled])

  function close() {
    setExpanded(false)
    trigger.current?.focus({ preventScroll: true })
  }

  function reveal(last = false) {
    flushSync(() => setExpanded(true))
    items().at(last ? -1 : 0)?.focus()
  }

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    if (!compact || disabled || !(event.target instanceof Element)) return
    const { key, target, shiftKey } = event
    if (key === 'Tab' && !event.ctrlKey && !event.metaKey) {
      if (target.matches(shiftKey ? '.reading-toggle' : '.notes-toggle')) {
        event.preventDefault()
        reveal(shiftKey)
      }
      return
    }
    if (open && key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      close()
    }
    if (!open && target === trigger.current && (key === 'ArrowDown' || key === 'ArrowUp')) {
      event.preventDefault()
      reveal(key === 'ArrowUp')
      return
    }
    if (!open || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) return
    event.preventDefault()
    const buttons = items()
    const index = buttons.findIndex(button => button === target)
    const next = key === 'Home' ? 0 : key === 'End' ? -1 : index + (key === 'ArrowDown' ? 1 : -1)
    buttons.at(next % buttons.length)?.focus()
  }

  const more = compact && <span className="file-more">
    <button ref={trigger} className="action" aria-expanded={open} aria-controls="file-extra"
      disabled={disabled} onClick={() => open ? close() : reveal()}>More<FileIcon name="down" /></button>
  </span>
  const groupProps = {
    ref: group, id: 'file-extra', className: 'file-extra', hidden: compact && !open,
    role: compact ? 'group' : undefined, 'aria-label': compact ? 'More file actions' : undefined,
    onClickCapture: open ? close : undefined,
  }
  return { more, keyDown, group: groupProps }
}
