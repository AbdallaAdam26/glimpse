import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react'

type Position = {
  scope: string
  index: number
  label: string
  top: number
  outerTop: number
}

export type Origin = { line: number; offset?: number; callPath?: Position }

function restore(panel: HTMLElement, position: Position) {
  const tree = panel.querySelector<HTMLElement>('.call-path')
  const button = tree?.querySelectorAll('button')[position.index]
  if (!tree || !button || button.getAttribute('aria-label') !== position.label) return
  panel.scrollTop = position.outerTop
  tree.scrollTop = position.top
  button.focus({ preventScroll: true })
  const bounds = (panel.clientHeight ? panel : tree).getBoundingClientRect()
  const node = button.getBoundingClientRect()
  if (node.top < bounds.top || node.bottom > bounds.bottom) button.scrollIntoView({ block: 'nearest' })
}

export function useCallPathReturn(scope: string, diagram: boolean, back?: () => Origin) {
  const panel = useRef<HTMLDivElement>(null)
  const clicked = useRef<Position | undefined>(undefined)
  const [pending, setPending] = useState<{ from: string; position: Position }>()
  const position = pending?.position.scope === scope ? pending.position : undefined

  function capture(event: MouseEvent<HTMLDivElement>) {
    if (pending) setPending(undefined)
    clicked.current = undefined
    const button = event.target instanceof Element && event.target.closest('button')
    const tree = button && button.closest('.call-path')
    const label = button && button.getAttribute('aria-label')
    if (!tree || !label) return
    clicked.current = {
      scope, label, index: Array.from(tree.querySelectorAll('button')).indexOf(button),
      top: tree.scrollTop, outerTop: event.currentTarget.scrollTop,
    }
  }

  useLayoutEffect(() => {
    if (!pending) return
    const node = panel.current
    if (!diagram || !node || !position) {
      if (!diagram || pending.from !== scope) setPending(undefined)
      return
    }
    const ready = () => {
      restore(node, position)
      setPending(undefined)
    }
    const tree = node.querySelector('.call-path')
    if (!tree || tree.querySelector('.call-tree')) return ready()
    const observer = new MutationObserver(() => {
      observer.disconnect()
      ready()
    })
    observer.observe(tree, { childList: true })
    return () => observer.disconnect()
  }, [pending, scope, position, diagram])

  return {
    panel, capture, resume: !!position,
    origin(line: number) {
      const callPath = clicked.current
      clicked.current = undefined
      return callPath?.scope === scope ? { line, callPath } : line
    },
    back: back && (() => {
      const { callPath } = back()
      setPending(diagram && callPath ? { from: scope, position: callPath } : undefined)
    }),
  }
}
