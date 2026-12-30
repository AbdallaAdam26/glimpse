import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { FileIcon } from './FileIcon'

export function useFileOverflow(disabled: boolean, projectName?: string) {
  const trigger = useRef<HTMLButtonElement>(null)
  const group = useRef<HTMLDivElement>(null)
  const [expanded, setExpanded] = useState(false)
  const open = expanded && !disabled
  const items = () => Array.from(group.current?.querySelectorAll<HTMLButtonElement>('button:enabled') ?? [])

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
    if (disabled || !(event.target instanceof Element)) return
    const { key, target } = event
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

  const more = <span className="file-more">
    <button ref={trigger} className="action" aria-expanded={open} aria-controls="file-extra"
      aria-label="File menu" data-hint={projectName ? projectName + ' · File menu' : 'File menu'}
      disabled={disabled} onClick={() => open ? close() : reveal()}>
      <FileIcon name="folder" />
      <span data-project={projectName}>{projectName || 'File'}</span>
      <FileIcon name="down" />
    </button>
  </span>
  const groupProps = {
    ref: group, id: 'file-extra', className: 'file-extra', hidden: !open,
    role: 'group', 'aria-label': 'File actions',
    onClickCapture: (event: React.MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('button:enabled')) close()
    },
  }
  return { more, keyDown, group: groupProps }
}
