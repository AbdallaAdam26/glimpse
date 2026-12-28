import { useMemo, useState } from 'react'
import { contextSource } from '../../editor/contextExcerpts'
import { ContextDisclosure } from '../ContextDisclosure'
import type { BlockContext } from '../../editor/blockContext'
import { manifest, reasons, selection, type Entry } from './manifest'
import type { Attachment, Workspace } from './attachment'
import { WorkspaceExcerpt, type Choice } from './WorkspaceExcerpt'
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
  const source = useMemo(() => selected && contextSource(selected.source, attachments), [selected, attachments])
  if (!ranges || !selected) return <p role="alert">No verified block range for this revision. Check the source and select the block again.</p>
  const { entries, primary } = ranges
  const key = JSON.stringify([[...included], attachments.map(item => item.request.relativePath)])

  function toggle(from: number) {
    const next = new Set(included)
    if (next.has(from)) next.delete(from)
    else next.add(from)
    setIncluded(next)
  }

  return <>
    <div className="preview-file"><bdi>{filename}</bdi> · Revision {block.revision}</div>
    <div className="preview-range"><RangeInfo entry={primary} /></div>
    {source == null ? <p role="alert">Invalid excerpt selection. Remove the affected excerpts and try again.</p>
      : <SourceText label="Selected source" key={key} source={source} />}
    {entries.length > 1 && <div role="group" aria-label="Optional same-file ranges">
      {entries.map(entry => entry.kind !== 'block' &&
        <label key={entry.from} className="preview-range">
          <input type="checkbox" checked={included.has(entry.from)} onChange={() => toggle(entry.from)} />
          <RangeInfo entry={entry} />
        </label>)}
    </div>}
    {block.rangesPartial && <div className="partial">Partial range list · Some supporting source may be missing.</div>}
    {workspace && <WorkspaceExcerpt workspace={workspace} imports={block.imports} items={attachments}
      change={setAttachments} choice={choice} choose={setChoice} />}
    {source != null && <CopyControls source={source} omitted={selected.omitted} attachments={attachments}
      choosing={!!choice} selectionKey={key} />}
  </>
}

export function ContextPreview(props: Props) {
  return <ContextDisclosure className="context-preview" block={props.block} text={props.text}
    label="Preview context" closeLabel="Close preview" region="Context preview">
    <Preview {...props} />
  </ContextDisclosure>
}
