import { useRef, useState } from 'react'
import type { SyntaxIssue } from '../editor/syntaxIssues'
import { Picker } from './Picker'

type Report = (items: SyntaxIssue[] | null) => void
type Request = { report: Report; items?: SyntaxIssue[] | null }

export function useSyntaxPicker(jump: (line: number, offset: number) => void) {
  const [request, setRequest] = useState<Request>()
  const current = useRef<Report | undefined>(undefined)

  function listIssues() {
    const report: Report = items => {
      if (current.current === report) setRequest({ report, items })
    }
    current.current = report
    setRequest({ report })
  }

  function close() {
    if (!current.current) return
    current.current = undefined
    setRequest(undefined)
  }

  const items = request?.items
  const choices = items?.map(({ excerpt, offset, line, column }) => ({
    id: String(offset),
    title: excerpt || 'Recovery point',
    location: 'L' + line + ' · C' + column,
    keywords: `line ${line} column ${column} ${line}:${column}`,
    run() {
      if (current.current !== request?.report) return
      close()
      jump(line, offset)
    },
  })) ?? []

  return {
    listIssues, close, onSyntaxIssues: request?.report,
    picker: request && <Picker title="Syntax issues" placeholder="Search recovery points"
      hint="Local parser recovery points only. Compiler diagnostics aren’t included."
      choices={choices} close={close} busy={items === undefined ? 'Checking syntax…' : undefined}
      error={items === null ? 'Parser check incomplete.' : undefined} empty="No parser issues found." />,
  }
}
