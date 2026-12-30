import { useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { EditorView } from '@codemirror/view'
import { mountEditor } from './mountEditor'
import { comparisonLabels, enableExpansion, prepareComparison, type Baseline } from './diskDiff'
import { revealChange } from './changeNavigation'
import './diskComparison.css'

type Props = { path: string; disk: string; buffer: string; baseline?: Baseline }

export function DiskComparison({ path, disk, buffer, baseline = 'disk' }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const editor = useRef<EditorView | null>(null)
  const [index, setIndex] = useState(0)
  const labels = comparisonLabels[baseline]
  const description = useId()
  const origin = baseline === 'snapshot' ? 'disk' : baseline
  const data = useMemo(() => prepareComparison(path, disk, buffer, origin, description),
    [path, disk, buffer, origin, description])

  useLayoutEffect(() => {
    if (!host.current || typeof data === 'string') return
    const view = mountEditor({ parent: host.current, state: data.state })
    editor.current = view
    setIndex(0)
    if (data.chunks.length) revealChange(view, data.chunks[0])
    enableExpansion(view)
    return () => {
      editor.current = null
      view.destroy()
    }
  }, [data])

  useLayoutEffect(() => {
    const view = editor.current
    if (baseline === 'snapshot' && view) {
      view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main) })
    }
  }, [baseline])

  if (typeof data === 'string') return <p role="status">{data}</p>

  const { chunks } = data
  function move(next: number) {
    if (!editor.current || !chunks[next]) return
    revealChange(editor.current, chunks[next])
    setIndex(next)
  }

  return <section className="disk-comparison" data-baseline={baseline} aria-label={labels.region}
    style={{ '--comparison-label': JSON.stringify(labels.legend) } as CSSProperties}>
    <span id={description} hidden>Read-only comparison. Minus lines are {labels.location}. Plus lines are in the editor.</span>
    <div className="disk-legend">
      <strong className="disk-old">− {labels.legend}</strong>
      <strong className="disk-new">+ In editor</strong>
      <div className="disk-navigation" role="group" aria-label="Change navigation">
        <button type="button" aria-label="Previous change" title="Previous change"
          aria-disabled={index === 0} onClick={() => move(index - 1)}>↑</button>
        <span role="status" aria-atomic="true">{chunks.length ? `Change ${index + 1} of ${chunks.length}` : 'No changes'}</span>
        <button type="button" aria-label="Next change" title="Next change"
          aria-disabled={index >= chunks.length - 1} onClick={() => move(index + 1)}>↓</button>
      </div>
      {data.coarse && <span>Approximate diff</span>}
      {data.marked && <span>Line endings shown as ⟨CRLF⟩, ⟨LF⟩ or ⟨CR⟩</span>}
    </div>
    <div className="disk-diff" ref={host} onKeyDown={event => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      const target = event.target
      if (!(target instanceof HTMLElement) || !target.matches('.cm-collapsedLines')) return
      event.preventDefault()
      target.click()
    }} />
  </section>
}
