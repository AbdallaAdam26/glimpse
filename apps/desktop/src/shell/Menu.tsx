import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from 'react'

export type MenuItem = { label: string; hint?: string; run: () => void } | 'line'

/** A small menu where the pointer is, kept inside the window. */
export function Menu({ label, at, items, onClose }: { label: string; at: { x: number; y: number }; items: MenuItem[]; onClose: () => void }) {
  const menu = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const node = menu.current!
    const before = document.activeElement
    const { width, height } = node.getBoundingClientRect()
    node.style.left = Math.max(6, Math.min(at.x, innerWidth - width - 6)) + 'px'
    node.style.top = Math.max(6, Math.min(at.y, innerHeight - height - 6)) + 'px'
    node.querySelector('button')?.focus()
    return () => { if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true }) }
  }, [])

  useEffect(() => {
    const outside = (event: Event) => { if (!menu.current?.contains(event.target as Node)) onClose() }
    addEventListener('pointerdown', outside, true)
    addEventListener('wheel', outside, true)
    // A click can take the window's focus away for a moment before it lands, and must not close what it is aimed at.
    let leaving: ReturnType<typeof setTimeout> | undefined
    const left = () => { leaving = setTimeout(() => { if (!document.hasFocus()) onClose() }, 200) }
    addEventListener('blur', left)
    return () => {
      clearTimeout(leaving)
      removeEventListener('pointerdown', outside, true)
      removeEventListener('wheel', outside, true)
      removeEventListener('blur', left)
    }
  }, [onClose])

  function keydown(event: KeyboardEvent) {
    const buttons = [...menu.current!.querySelectorAll('button')]
    const now = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const { key } = event
    if (key === 'Escape' || key === 'Tab') onClose()
    else if (key === 'ArrowDown') buttons[(now + 1) % buttons.length].focus()
    else if (key === 'ArrowUp') buttons.at(now - 1)!.focus()
    else return
    event.preventDefault()
  }

  return <div className="menu" role="menu" aria-label={label} ref={menu} onKeyDown={keydown} onContextMenu={event => event.preventDefault()}>
    {items.map((item, index) => item === 'line' ? <hr key={index} /> :
      <button key={item.label} type="button" role="menuitem" tabIndex={-1} onPointerMove={event => event.currentTarget.focus()}
        onClick={() => { onClose(); item.run() }}>
        {item.label}{item.hint && <kbd>{item.hint}</kbd>}
      </button>)}
  </div>
}
