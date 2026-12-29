import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { digestUpdates, type BlockDigest } from './blockDigest'
import { displaySummaries, type FileSummaries, type SummaryRow } from './fileSummaries'

type Report = (digest: BlockDigest | null) => void

export function bufferDigest(editor: { current: EditorView | null }, path: string) {
  let report: Report | undefined
  let open: FileSummaries | undefined
  let latest: { digest: BlockDigest | null, rows: SummaryRow[] } | undefined
  const activate: FileSummaries = (line, offset) => open?.(line, offset)

  function display() {
    const view = editor.current
    if (view) displaySummaries(view, open && latest ? latest.rows : [], activate)
  }

  const updates = digestUpdates(path, (digest, shared) => {
    const rows: SummaryRow[] = []
    for (const { name, line, offset, summary } of digest?.items ?? []) {
      if (summary && !shared.has(line)) rows.push({ name, line, offset, summary })
    }
    latest = { digest, rows }
    if (open) display()
    report?.(digest)
  })

  function cancel() {
    updates.cancel()
    latest = undefined
    report = undefined
    open = undefined
  }

  return {
    configure(next?: Report, callback?: FileSummaries) {
      const start = !report && !open
      const publish = !report && next
      const toggle = !!callback !== !!open
      report = next
      open = callback
      if (toggle) display()
      if (!report && !open) cancel()
      else if (start && editor.current) updates.refresh(editor.current.state)
      else if (publish && latest) publish(latest.digest)
    },
    changed(state: EditorState) {
      if (!report && !open) return
      latest = undefined
      updates.refresh(state)
      report?.(null)
    },
    cancel,
  }
}
