import { useLayoutEffect, useRef } from 'react'
import type { ReportLine } from '../context/useEvidenceLine'

export function useReportedLine(line: number | undefined, report?: ReportLine) {
  const active = useRef<{ line: number; report: ReportLine } | undefined>(undefined)

  useLayoutEffect(() => {
    const previous = active.current
    if (line === undefined || !report) {
      active.current = undefined
      previous?.report(undefined)
      return
    }
    active.current = { line, report }
    if (previous?.line !== line) report(line)
  }, [line, report])

  useLayoutEffect(() => () => {
    active.current?.report(undefined)
    active.current = undefined
  }, [])
}
