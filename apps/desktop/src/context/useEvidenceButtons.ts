import { useLayoutEffect, useRef, type PointerEvent, type SyntheticEvent } from 'react'
import type { ReportLine } from './useEvidenceLine'

export function useEvidenceButtons(report?: ReportLine, visibleCount?: number) {
  const active = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => {
    if (active.current && !active.current.isConnected) {
      active.current = null
      report?.(undefined)
    }
  })
  useLayoutEffect(() => () => {
    active.current = null
    report?.(undefined)
  }, [report, visibleCount])

  return (line: number, activate?: () => void) => {
    if (!report) return { onClick: activate }
    function show(event: SyntheticEvent<HTMLButtonElement>) {
      active.current = event.currentTarget
      report?.(line)
    }
    function clear(event: SyntheticEvent<HTMLButtonElement>) {
      if (active.current !== event.currentTarget) return
      active.current = null
      report?.(undefined)
    }
    const handlers = {
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        if (event.pointerType !== 'touch') show(event)
      },
      onPointerLeave: clear,
      onPointerCancel: clear,
      onFocus: show,
      onBlur: clear,
    }
    if (!activate) return handlers
    return {
      ...handlers,
      onClick(event: SyntheticEvent<HTMLButtonElement>) {
        clear(event)
        activate()
      },
    }
  }
}
