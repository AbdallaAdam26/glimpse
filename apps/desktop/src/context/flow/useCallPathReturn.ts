import { useLayoutEffect, useRef, useState, type MouseEvent } from 'react'

export type Position = {
  view: 'Call path' | 'Relationships' | 'Callers'
  scope: string
  index: number
  label: string
  top: number
  outerTop: number
}

export type Origin = { line: number; offset?: number; diagramPosition?: Position }

function restore(panel: HTMLElement, position: Position) {
  const path = position.view === 'Call path'
  const tree = panel.querySelector<HTMLElement>(path ? '.call-path' : '.block-diagram')
  const button = tree?.querySelectorAll<HTMLButtonElement>(path ? 'button' : '.relation-node')[position.index]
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
    const action = event.target instanceof Element && event.target.closest('button')
    if (!action) return
    const path = action.closest('.call-path')
    const button = path ? action : action.closest('.relation-item')?.querySelector<HTMLButtonElement>('.relation-node')
    const tree = button?.closest('.block-diagram')
    const label = button?.getAttribute('aria-label')
    if (!tree || !label || !button) return
    const caller = tree.classList.contains('caller-map')
    if (!path && !action.closest(caller ? '.flow-source' : '.relation-actions')) return
    clicked.current = {
      view: path ? 'Call path' : caller ? 'Callers' : 'Relationships',
      scope, label, index: Array.from(tree.querySelectorAll(path ? 'button' : '.relation-node')).indexOf(button),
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
    panel, capture, resume: position,
    origin(line: number) {
      const diagramPosition = clicked.current
      clicked.current = undefined
      return diagramPosition?.scope === scope ? { line, diagramPosition } : line
    },
    back: back && (() => {
      const { diagramPosition } = back()
      setPending(diagram && diagramPosition ? { from: scope, position: diagramPosition } : undefined)
    }),
  }
}
