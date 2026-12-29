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
    const tree = button.closest('.call-tree')
    const context = button.closest('#context')
    if (!node || !panel || !tree || !context) return
    const place = () => {
      const box = button.getBoundingClientRect()
      const viewport = context.hasAttribute('data-short') ? panel.parentElement : panel
      const bounds = (viewport ?? panel).getBoundingClientRect()
      const graph = tree.getBoundingClientRect()
      const pane = context.getBoundingClientRect()
      node.hidden = box.bottom <= Math.max(0, bounds.top, pane.top) ||
        box.top >= Math.min(innerHeight, bounds.bottom, pane.bottom)
      if (node.hidden) return

      const gap = 8
      const stacked = Math.round(pane.width) === innerWidth && !context.hasAttribute('data-expanded')
      node.toggleAttribute('data-docked', stacked)
      node.style.setProperty('--tree-width', graph.width + 'px')
      const { width, height } = node.getBoundingClientRect()
      if (stacked) {
        node.style.left = '0px'
        node.style.top = Math.max(0, pane.top - height) + 'px'
        return
      }

      let left = Math.min(box.left, graph.right - width)
      let top = graph.bottom + gap
      if (top + height + gap > Math.min(bounds.bottom, innerHeight)) {
        const space = width + 2 * gap
        if (pane.left >= space || innerWidth - pane.right >= space) {
          left = pane.left >= space ? pane.left - width - gap : pane.right + gap
          top = Math.min(box.top, innerHeight - height - gap)
        } else {
          top = Math.max(bounds.top, graph.top) - height - gap
        }
      }
      node.style.left = Math.max(gap, Math.min(left, innerWidth - width - gap)) + 'px'
      node.style.top = Math.max(gap, top) + 'px'
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(panel)
    observer.observe(tree)
    observer.observe(context)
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
