import { useRef, useState } from 'react'

type Report<T> = (result: T | null) => void
type Request<T> = { report: Report<T>; result?: T | null }

export type Jump = (line: number, offset?: number) => void

export function useBufferPicker<T>(jump: Jump) {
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

  function select(line: number, offset?: number) {
    if (!request || current.current !== request.report) return
    close()
    jump(line, offset)
  }

  return { open, close, select, report: request?.report, result: request?.result }
}
