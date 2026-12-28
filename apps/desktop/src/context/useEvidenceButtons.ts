import { useLayoutEffect, useRef, type PointerEvent, type SyntheticEvent } from 'react'
import type { ReportLine } from './useEvidenceLine'

export function useEvidenceButtons(report: ReportLine, visibleCount: number) {
  const active = useRef<HTMLButtonElement | null>(null)
  useLayoutEffect(() => () => {
    active.current = null
    report(undefined)
  }, [report, visibleCount])

  return (line: number, activate: () => void) => {
    function show(event: SyntheticEvent<HTMLButtonElement>) {
      active.current = event.currentTarget
      report(line)
    }
    function clear(event: SyntheticEvent<HTMLButtonElement>) {
      if (active.current !== event.currentTarget) return
      active.current = null
      report(undefined)
    }
    return {
      onPointerMove(event: PointerEvent<HTMLButtonElement>) {
        if (event.pointerType !== 'touch') show(event)
      },
      onPointerLeave: clear,
      onPointerCancel: clear,
      onFocus: show,
      onBlur: clear,
      onClick(event: SyntheticEvent<HTMLButtonElement>) {
        clear(event)
        activate()
      },
    }
  }
}
