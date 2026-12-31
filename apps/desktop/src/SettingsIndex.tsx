import { FileIcon } from './navigation/FileIcon'
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'

const sections = [
  ['General', 'M3 4h14M3 10h14M3 16h14M7 2v4m6 2v4m-6 2v4'],
  ['Typography', 'reading'],
  ['Editor display', 'M3 3h14v11H3zM7 17h6m-3-3v3M7 3v11'],
  ['Summaries', 'M3 4h14M3 8h9M3 12h14M3 16h6'],
  ['Explain', 'M3 3h14v14H3zM11 3v14m3-10h.3M14 10h.3'],
  ['Privacy', 'lock'],
  ['Code & editing', 'code'],
  ['Shortcuts', 'M6 6v8a2 2 0 1 1-2-2h12a2 2 0 1 1-2 2V6a2 2 0 1 1 2 2H4a2 2 0 1 1 2-2Z'],
  ['Connections', 'M6 12a4 4 0 0 1 0-6l2-2a4 4 0 0 1 6 0m0 4a4 4 0 0 1 0 6l-2 2a4 4 0 0 1-6 0m2-4 4-4'],
]

export function SettingsIndex() {
  const nav = useRef<HTMLElement>(null)
  const [active, setActive] = useState(0)

  useLayoutEffect(() => {
    const panel = nav.current?.closest('dialog')?.querySelector('.reading-content')
    if (!panel) return
    const headings = [...panel.querySelectorAll('h3[id^="reading-section-"]')]
    const track = () => {
      const { top, bottom } = panel.getBoundingClientRect()
      const focus = document.activeElement
      if (focus && panel.contains(focus)) {
        const focused = headings.reduce((previous, node, index) =>
          node === focus || node.compareDocumentPosition(focus) & Node.DOCUMENT_POSITION_FOLLOWING ? index : previous, -1)
        const y = focus.getBoundingClientRect().top
        if (focused >= 0 && y >= top && y < bottom) {
          setActive(focused)
          return
        }
      }
      if (panel.scrollTop && panel.scrollHeight - panel.clientHeight - panel.scrollTop <= 1) {
        setActive(headings.length - 1)
        return
      }
      const first = headings.findIndex(node => node.getBoundingClientRect().top > top + 28)
      setActive(first < 0 ? headings.length - 1 : Math.max(0, first - 1))
    }
    panel.addEventListener('scroll', track)
    panel.addEventListener('focusin', track)
    const observer = new ResizeObserver(track)
    observer.observe(panel)
    return () => {
      observer.disconnect()
      panel.removeEventListener('scroll', track)
      panel.removeEventListener('focusin', track)
    }
  }, [])

  useLayoutEffect(() => {
    nav.current?.children[active]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [active])

  function move(event: KeyboardEvent<HTMLElement>) {
    if (event.target instanceof HTMLSelectElement || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const items = nav.current!.querySelectorAll('button')
    const current = [...items].indexOf(event.target as HTMLButtonElement)
    const next = { Home: 0, End: items.length - 1, ArrowUp: current - 1, ArrowDown: current + 1,
      ArrowLeft: current - 1, ArrowRight: current + 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    items[(next + items.length) % items.length].focus()
  }

  function jump(index: number) {
    const section = document.getElementById('reading-section-' + index)
    section?.focus({ preventScroll: true })
    setActive(index)
    section?.scrollIntoView({ block: 'start' })
  }

  return <nav ref={nav} aria-label="Settings sections" onKeyDown={move}>
    {sections.map(([name, path], index) => <button key={name} className="action" aria-current={index === active ? 'location' : undefined}
      aria-controls={'reading-section-' + index} onClick={() => jump(index)}>
      {path === 'reading' || path === 'lock' || path === 'code' ? <FileIcon name={path} />
        : <svg aria-hidden="true" width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor"
        strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5"><path d={path} /></svg>}
      {name}
    </button>)}
    <label className="section-picker">Section
      <select value={active} onChange={event => jump(Number(event.target.value))}>
        {sections.map(([name], index) => <option key={name} value={index}>{name}</option>)}
      </select>
    </label>
  </nav>
}

export function SettingsHeading({ index }: { index: number }) {
  return <h3 tabIndex={-1} id={'reading-section-' + index}>{sections[index][0]}</h3>
}
