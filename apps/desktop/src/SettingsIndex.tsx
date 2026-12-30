import { useLayoutEffect, useRef, useState } from 'react'

const sections = ['General', 'Typography', 'Editor display', 'Summaries', 'Context', 'Privacy', 'Code & editing', 'Shortcuts', 'Connections']

export function SettingsIndex() {
  const nav = useRef<HTMLElement>(null)
  const [active, setActive] = useState(0)

  useLayoutEffect(() => {
    const panel = nav.current?.closest('dialog')
    if (!panel) return
    const headings = [...panel.querySelectorAll('h3[id^="reading-section-"]')]
    const track = () => {
      const top = panel.getBoundingClientRect().top + 70
      const focus = document.activeElement
      if (focus && panel.contains(focus) && !focus.closest('nav, footer, .profile-heading')) {
        const focused = headings.reduce((previous, node, index) =>
          node === focus || node.compareDocumentPosition(focus) & Node.DOCUMENT_POSITION_FOLLOWING ? index : previous, -1)
        const y = focus.getBoundingClientRect().top
        if (focused >= 0 && y >= top - 16 && y < panel.getBoundingClientRect().bottom - 44) {
          setActive(focused)
          return
        }
      }
      if (panel.scrollTop && panel.scrollHeight - panel.clientHeight - panel.scrollTop <= 1) {
        setActive(headings.length - 1)
        return
      }
      const first = headings.findIndex(node => node.getBoundingClientRect().top > top)
      setActive(first < 0 ? headings.length - 1 : Math.max(0, first - 1))
    }
    panel.addEventListener('scroll', track)
    panel.addEventListener('focusin', track)
    return () => {
      panel.removeEventListener('scroll', track)
      panel.removeEventListener('focusin', track)
    }
  }, [])

  function jump(index: number) {
    const section = document.getElementById('reading-section-' + index)
    section?.focus({ preventScroll: true })
    setActive(index)
    section?.scrollIntoView({ block: 'start' })
  }

  return <nav ref={nav} aria-label="Settings sections">
    {sections.map((name, index) => <button key={name} className="action" aria-current={index === active ? 'location' : undefined} onClick={() => jump(index)}>{name}</button>)}
  </nav>
}

export function SettingsHeading({ index }: { index: number }) {
  return <h3 tabIndex={-1} id={'reading-section-' + index}>{sections[index]}</h3>
}
