import { useLayoutEffect, useMemo, useRef } from 'react'
import { EditorView } from '@codemirror/view'
import { enableExpansion, prepareComparison } from './diskDiff'
import './diskComparison.css'

type Props = { path: string; disk: string; buffer: string; baseline?: 'disk' | 'checkpoint' }

export function DiskComparison({ path, disk, buffer, baseline = 'disk' }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const checkpoint = baseline === 'checkpoint'
  const data = useMemo(() => prepareComparison(path, disk, buffer, baseline), [path, disk, buffer, baseline])

  useLayoutEffect(() => {
    if (!host.current || typeof data === 'string') return
    const view = new EditorView({ parent: host.current, state: data.state })
    enableExpansion(view)
    return () => view.destroy()
  }, [data])

  if (typeof data === 'string') return <p role="status">{data}</p>

  return <section className="disk-comparison" data-baseline={baseline}
    aria-label={checkpoint ? 'Read-only checkpoint differences' : 'Read-only differences'}>
    <div className="disk-legend">
      <strong className="disk-old">− {checkpoint ? 'Checkpoint' : 'On disk'}</strong>
      <strong className="disk-new">+ In editor</strong>
      <span role="status">{data.summary}</span>
      {data.marked && <span>Line endings shown as ⟨CRLF⟩, ⟨LF⟩ or ⟨CR⟩</span>}
    </div>
    <div className="disk-diff" ref={host} onKeyDown={event => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      const target = event.target
      if (!(target instanceof HTMLElement) || !target.matches('.cm-collapsedLines')) return
      event.preventDefault()
      target.click()
      event.currentTarget.querySelector<HTMLElement>('.cm-content')?.focus({ preventScroll: true })
    }} />
  </section>
}
