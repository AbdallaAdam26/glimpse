import { useLayoutEffect, useRef, useState, type PointerEvent, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import type { ReportLine } from '../useEvidenceLine'

type Target = { button: HTMLButtonElement; line: number; purpose?: string }
type ButtonEvent = SyntheticEvent<HTMLButtonElement>

export function useCallPreview(report: ReportLine | undefined, go: (line: number) => void) {
  const [active, setActive] = useState<Target>()
  useLayoutEffect(() => {
    const clear = () => setActive(undefined)
    window.addEventListener('blur', clear)
    return () => window.removeEventListener('blur', clear)
  }, [])
  useLayoutEffect(() => {
    report?.(active?.line)
    return () => report?.(undefined)
  }, [active, report])

  function link(line: number, purpose?: string) {
    function show(event: ButtonEvent) {
      const button = event.currentTarget
      setActive(previous => previous?.button === button ? previous : { button, line, purpose })
    }
    function clear(event: ButtonEvent) {
      const button = event.currentTarget
      setActive(previous => previous?.button === button ? undefined : previous)
    }
    return {
      'aria-description': purpose,
      onFocus: show,
      onBlur: clear,
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        if (event.pointerType !== 'touch') show(event)
      },
      onPointerLeave: clear,
      onPointerCancel: clear,
      onClick() {
        setActive(undefined)
        go(line)
      },
    }
  }
  return { link, active }
}

export function CallPurpose({ button, purpose }: Target) {
  const tip = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = tip.current
    const panel = button.closest('.call-path')
    if (!node || !panel) return
    function place() {
      if (!node || !panel) return
      const box = button.getBoundingClientRect()
      const bounds = panel.getBoundingClientRect()
      node.hidden = box.bottom <= bounds.top || box.top >= bounds.bottom
      node.style.left = Math.max(8, Math.min(box.left, innerWidth - node.offsetWidth - 8)) + 'px'
      node.style.top = (box.bottom + node.offsetHeight + 12 <= innerHeight
        ? box.bottom + 6 : Math.max(4, box.top - node.offsetHeight - 6)) + 'px'
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(panel)
    observer.observe(node)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [button, purpose])
  return createPortal(<div ref={tip} className="call-purpose" aria-hidden="true">{purpose}</div>, document.body)
}
