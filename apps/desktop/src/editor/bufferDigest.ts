import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { digestUpdates, type BlockDigest } from './blockDigest'
import { displaySummaries, type FileSummaries, type SummaryRow } from './fileSummaries'

export type OutlineListener = (state: EditorState, rows: SummaryRow[], hints: boolean) => void
type Report = (digest: BlockDigest | null) => void

export function bufferDigest(editor: { current: EditorView | null }, path: string) {
  let listener: OutlineListener | undefined
  let report: Report | undefined
  let open: FileSummaries | undefined
  let hints = false
  let latest: { digest: BlockDigest | null, rows: SummaryRow[] } | undefined
  const activate: FileSummaries = (...args) => open?.(...args)

  function display() {
    const view = editor.current
    if (!view) return
    const rows = open && latest ? latest.rows : []
    displaySummaries(view, rows, activate, hints)
    listener?.(view.state, rows, hints)
  }

  const updates = digestUpdates(path, (digest, shared, ranges) => {
    const rows: SummaryRow[] = []
    for (const { name, line, offset, summary, insights } of digest?.items ?? []) {
      if (!summary || shared.has(line)) continue
      const tradeoff = insights?.find(item => item.kind === 'tradeoff')
      const hint = tradeoff && { text: tradeoff.text, line: tradeoff.line }
      rows.push({ name, line, offset, summary, hint, range: ranges.get(offset) })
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
    observe(next: OutlineListener) {
      listener = next
      if (editor.current) next(editor.current.state, open && latest ? latest.rows : [], hints)
      return () => { listener = undefined }
    },
    configure(next?: Report, callback?: FileSummaries, showHints = false) {
      const start = !report && !open
      const publish = !report && next
      const toggle = !!callback !== !!open || (!!callback && hints !== showHints)
      hints = showHints
      report = next
      open = callback
      if (toggle) display()
      if (!report && !open) cancel()
      else if (start && editor.current) updates.refresh(editor.current.state)
      else if (publish && latest) publish(latest.digest)
    },
    changed(state: EditorState) {
      if (open) listener?.(state, [], hints)
      if (!report && !open) return
      latest = undefined
      updates.refresh(state)
      report?.(null)
    },
    cancel,
  }
}
