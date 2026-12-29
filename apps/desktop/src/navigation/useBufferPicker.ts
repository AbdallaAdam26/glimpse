import { useRef, useState } from 'react'

type Report<T> = (result: T | null) => void
type Request<T> = { report: Report<T>; result?: T | null }

export type Jump<T = never> = (line: number, offset?: number, detail?: T) => void

export function usePickerRequest<T>() {
  const [request, setRequest] = useState<Request<T>>()
  const current = useRef<Report<T> | undefined>(undefined)

  function open() {
    const report: Report<T> = result => {
      if (current.current === report) setRequest({ report, result })
    }
    current.current = report
    setRequest({ report })
    return report
  }

  function close() {
    if (!current.current) return
    current.current = undefined
    setRequest(undefined)
  }

  const isCurrent = () => !!request && current.current === request.report
  return { open, close, isCurrent, report: request?.report, result: request?.result }
}

export function useBufferPicker<T, Detail = never>(jump: Jump<Detail>) {
  const picker = usePickerRequest<T>()

  function select(line: number, offset?: number, detail?: Detail) {
    if (!picker.isCurrent()) return
    picker.close()
    jump(line, offset, detail)
  }

  return { ...picker, select }
}
