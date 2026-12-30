import { useBufferPicker, type Jump } from './useBufferPicker'
import type { SyntaxIssue } from '../editor/syntaxIssues'
import { Picker } from './Picker'

export function useSyntaxPicker(jump: Jump) {
  const { open, close, select, report, result: items } = useBufferPicker<SyntaxIssue[]>(jump)
  const choices = items?.map(({ excerpt, offset, line, column, point }) => ({
    id: String(offset),
    title: excerpt || 'Blank line',
    point: excerpt ? point : undefined,
    location: 'L' + line + ' · C' + column,
    keywords: `line ${line} column ${column} ${line}:${column}`,
    run: () => select(line, offset),
  })) ?? []

  return {
    listIssues: open, close, onSyntaxIssues: report,
    picker: report && <Picker title="Syntax issues" placeholder="Search syntax issues"
      hint="Local syntax check only. Compiler diagnostics aren’t included."
      choices={choices} close={close} busy={items === undefined ? 'Checking syntax…' : undefined}
      error={items === null ? 'Parser check incomplete.' : undefined} empty="No parser issues found." />,
  }
}
