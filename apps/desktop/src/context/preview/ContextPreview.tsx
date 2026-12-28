import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { isPython } from '../../editor/languages'
import type { BlockContext } from '../../editor/blockContext'
import { manifest, reasons, selection, type Entry } from './manifest'
import type { Attachment, Workspace } from './attachment'
import { WorkspaceExcerpt } from './WorkspaceExcerpt'
import { CopyContext } from './CopyContext'
import { SourceText } from './SourceText'
import './preview.css'

type Props = { block: BlockContext; text: string; filename: string; workspace?: Workspace }

function RangeInfo({ entry }: { entry: Entry }) {
  const { line, endLine, label, bytes, kind } = entry
  return <span>
    <span>{reasons[kind]}{label && (kind === 'import' || kind === 'definition') && ' · ' + label}</span>
    <small title="Line numbers · UTF-8 bytes · UTF-16 offsets, end exclusive">L{line}{endLine !== line && '–' + endLine} · {bytes} bytes · [{entry.from}, {entry.to})</small>
  </span>
}

function Preview({ block, text, filename, workspace }: Props) {
  const [attachment, setAttachment] = useState<Attachment>()
  const ranges = useMemo(() => manifest(text, block, isPython(filename)), [text, block, filename])
  const [included, setIncluded] = useState(new Set<number>())
  const selected = useMemo(() => ranges && selection(ranges.entries, included), [ranges, included])
  if (!ranges || !selected) return <p role="alert">No verified block range for this revision. Check the source and select the block again.</p>
  const { entries, primary } = ranges
  const key = [...included].join(',') + (attachment ? ':attached' : '')
  const source = attachment ? selected.source + '\n\n' + attachment.range.source : selected.source
  const bytes = selected.bytes + (attachment ? 2 + attachment.range.bytes : 0)

  function toggle(from: number) {
    const next = new Set(included)
    if (next.has(from)) next.delete(from)
    else next.add(from)
    setIncluded(next)
  }

  return <>
    <div className="preview-file"><bdi>{filename}</bdi> · Revision {block.revision}</div>
    <div className="preview-range"><RangeInfo entry={primary} /></div>
    <SourceText label="Selected source" key={'source-' + key} source={source} />
    {entries.length > 1 && <div role="group" aria-label="Optional same-file ranges">
      {entries.map(entry => entry.kind !== 'block' &&
        <label key={entry.from} className="preview-range">
          <input type="checkbox" checked={included.has(entry.from)} onChange={() => toggle(entry.from)} />
          <RangeInfo entry={entry} />
        </label>)}
    </div>}
    {block.rangesPartial && <div className="partial">Partial range list · Some supporting source may be missing.</div>}
    {workspace && <WorkspaceExcerpt workspace={workspace} item={attachment} change={setAttachment} />}
    <div className="preview-total" role="status">
      {bytes} UTF-8 bytes · {selected.omitted} optional {selected.omitted === 1 ? 'range' : 'ranges'} omitted
    </div>
    <CopyContext key={key} source={source} attachment={attachment} />
  </>
}

export function ContextPreview(props: Props) {
  const [snapshot, setSnapshot] = useState<Props>()
  const open = snapshot?.block === props.block && snapshot.text === props.text
  const trigger = useRef<HTMLButtonElement>(null)
  const id = useId()

  useLayoutEffect(() => {
    if (open) trigger.current?.scrollIntoView({ block: 'start' })
  }, [open])

  return <div className="context-preview" onKeyDown={event => {
    if (open && event.key === 'Escape' && !event.nativeEvent.isComposing) {
      event.stopPropagation()
      event.preventDefault()
      setSnapshot(undefined)
      trigger.current?.focus()
    }
  }}>
    <button ref={trigger} className="action preview-toggle" aria-expanded={open} aria-controls={id}
      onClick={() => setSnapshot(open ? undefined : props)}>{open ? 'Close preview' : 'Preview context'}</button>
    <div id={id} role="region" aria-label="Context preview" hidden={!open}>
      {open && <Preview {...props} />}
    </div>
  </div>
}
