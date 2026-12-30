import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { contextSource } from '../../editor/contextExcerpts'
import { contextOmissions } from '../../editor/contextOmissions'
import { ContextOmissions } from '../../intelligence/ContextOmissions'
import { ContextDisclosure } from '../ContextDisclosure'
import type { BlockContext } from '../../editor/blockContext'
import { manifest, reasons, selection, type Entry } from './manifest'
import type { Attachment, Workspace } from './attachment'
import { WorkspaceExcerpt, type Choice } from './WorkspaceExcerpt'
import { useOmissionReview } from './useOmissionReview'
import { CopyContext } from './CopyContext'
import { CopyControls } from './CopyControls'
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
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [choice, setChoice] = useState<Choice>()
  const ranges = useMemo(() => manifest(text, block, filename), [text, block, filename])
  const [included, setIncluded] = useState(new Set<number>())
  const selected = useMemo(() => ranges && selection(ranges.entries, included), [ranges, included])
  const combined = useMemo(() => selected && contextSource(selected.source, attachments), [selected, attachments])
  const { omitted, review, resetOmissions, setOmitted, acknowledge } = useOmissionReview()
  const warning = useId()
  const preview = useMemo(() => combined == null ? null : contextOmissions(combined, omitted), [combined, omitted])
  const blocked = combined != null && !preview
  const alert = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (blocked) alert.current?.scrollIntoView({ block: 'nearest' })
  }, [blocked])
  const lines = useMemo(() => {
    if (combined == null) return []
    return preview?.lines ?? contextOmissions(combined, new Set())?.lines ?? []
  }, [combined, preview])
  if (!ranges || !selected) return <p role="alert">No verified block range for this revision. Check the source and select the block again.</p>
  const { entries, primary } = ranges
  const key = JSON.stringify([[...included], attachments.map(item => item.request.relativePath)])

  function toggle(from: number) {
    const next = new Set(included)
    if (next.has(from)) next.delete(from)
    else next.add(from)
    setIncluded(next)
    resetOmissions()
  }

  function changeAttachments(next: Attachment[]) {
    setAttachments(next)
    resetOmissions()
  }

  return <>
    <div className="preview-file"><bdi>{filename}</bdi> · Revision {block.revision}</div>
    <div className="preview-range"><RangeInfo entry={primary} /></div>
    {combined == null ? <p role="alert">Invalid excerpt selection. Remove the affected excerpts and try again.</p>
      : preview && <SourceText label="Selected source" key={key} source={preview.source} />}
    {entries.length > 1 && <div role="group" aria-label="Optional same-file ranges">
      {entries.map(entry => entry.kind !== 'block' &&
        <label key={entry.from} className="preview-range">
          <input type="checkbox" checked={included.has(entry.from)} onChange={() => toggle(entry.from)} />
          <RangeInfo entry={entry} />
        </label>)}
    </div>}
    {block.rangesPartial && <div className="partial">Partial range list · Some supporting source may be missing.</div>}
    {workspace && <WorkspaceExcerpt workspace={workspace} imports={block.imports} items={attachments}
      change={changeAttachments} choice={choice} choose={setChoice} />}
    {review === 'required' && <div className="partial" role="alert" id={warning}>
      Omissions were cleared. Check the new selection and reapply any omissions before copying.
    </div>}
    <ContextOmissions lines={lines} omitted={omitted} change={setOmitted} />
    {review && preview && <label className="preview-range">
      <input type="checkbox" checked={review === 'reviewed'} aria-describedby={review === 'required' ? warning : undefined}
        onChange={event => acknowledge(event.target.checked)} />
      I reviewed the new selection
    </label>}
    {blocked && <div ref={alert}>
      <div className="partial" role="alert">Copy blocked. Check the omitted value for a missing or ambiguous closing quote or key footer.</div>
      <CopyContext source="" attachments={attachments} disabled />
    </div>}
    {preview &&
      <CopyControls source={preview.source} omitted={selected.omitted} attachments={attachments}
        choosing={!!choice} reviewRequired={review === 'required'} selectionKey={key + ':' + [...omitted].join(',')} />}
  </>
}

export function ContextPreview(props: Props) {
  return <ContextDisclosure className="context-preview" block={props.block} text={props.text}
    label="Preview context" shortLabel="Preview" closeLabel="Close preview" region="Context preview">
    <Preview {...props} />
  </ContextDisclosure>
}
