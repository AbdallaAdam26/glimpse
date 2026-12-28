import { useLayoutEffect, useRef, type PointerEvent, type SyntheticEvent } from 'react'
import type { BlockContext } from '../blockContext'

export function useRelationshipEvidence(block: BlockContext, report?: (line: number | undefined) => void) {
  const active = useRef<HTMLButtonElement | null>(null)

  function clear() {
    if (!active.current) return
    active.current = null
    report?.(undefined)
  }

  useLayoutEffect(() => clear, [block, block.revision, report])

  function button(line?: number) {
    if (!report) return {}
    function show(event: SyntheticEvent<HTMLButtonElement>) {
      if (!line || !Number.isSafeInteger(line) || line < 1) return clear()
      if (active.current === event.currentTarget) return
      active.current = event.currentTarget
      report?.(line)
    }
    function hide(event: SyntheticEvent<HTMLButtonElement>) {
      if (active.current === event.currentTarget) clear()
    }
    return {
      onFocus: show,
      onBlur: hide,
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        if (event.pointerType !== 'touch') show(event)
      },
      onPointerLeave: hide,
      onPointerCancel: hide,
    }
  }

  return { button, clear }
}
