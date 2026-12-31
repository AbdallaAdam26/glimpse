import { useLayoutEffect, useRef } from 'react'
import { Check } from 'lucide-react'

type Item = [label: string, action: () => void, checked?: boolean]
export type Menu = { anchor: HTMLElement; items: Item[]; x?: number; y?: number }

export function ProjectMenu({ menu, close }: { menu: Menu; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current!
    const box = menu.anchor.getBoundingClientRect()
    el.style.top = Math.max(4, Math.min(menu.y ?? box.bottom + 2, innerHeight - el.offsetHeight - 5)) + 'px'
    el.style.left = Math.max(4, Math.min(menu.x ?? box.left, innerWidth - el.offsetWidth - 5)) + 'px'
    el.querySelector('button')?.focus()
    function dismiss(event: Event) {
      if (event.target instanceof Node && !el.contains(event.target)) close()
    }
    document.addEventListener('pointerdown', dismiss)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('resize', close)
    }
  }, [menu, close])

  function restore() {
    menu.anchor.focus({ preventScroll: true })
    close()
  }
  return <div ref={ref} role="menu" onKeyDown={event => {
    event.stopPropagation()
    const items = Array.from(event.currentTarget.querySelectorAll('button'))
    const index = items.indexOf(document.activeElement as HTMLButtonElement)
    if (event.key === 'Escape' || event.key === 'Tab') restore()
    else if (event.key === 'ArrowDown') items[(index + 1) % items.length].focus()
    else if (event.key === 'ArrowUp') items.at(index - 1)?.focus()
    else return
    event.preventDefault()
  }}>
    {menu.items.map(([label, action, checked]) =>
      <button key={label} role={checked === undefined ? 'menuitem' : 'menuitemcheckbox'} aria-checked={checked}
        onClick={() => { restore(); action() }}>{label}{checked && <Check />}</button>)}
  </div>
}
