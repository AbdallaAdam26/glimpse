import { revealFirst } from '../revealFirst'
import { useContext, useEffect, useEffectEvent, useLayoutEffect, useId, useMemo, useState } from 'react'
import { FileIcon } from '../navigation/FileIcon'
import { DiskReview } from '../recovery/useDiskStatus'
import { ContextDisclosure } from '../context/ContextDisclosure'
import type { BlockContext } from '../editor/blockContext'
import type { ReviewedSelection } from './useExplanation'
import type { AccessWorkspace } from './accessWorkspace'
import { checkWorkspace } from './checkWorkspace'
import { ManualHandoff } from './ManualHandoff'
import { ExcludedRanges } from './ExcludedRanges'
import { OpenCodeGoDetails } from './OpenCodeGoDetails'
import { SourceReview } from './SourceReview'
import './accessReview.css'

export type { AccessWorkspace } from './accessWorkspace'
type ReviewProps = {
  path: string
  selection: ReviewedSelection
  block: BlockContext
  text: string
  dirty?: boolean
  jump: (line: number) => void
}

const diskLabels = {
  unchanged: 'Disk matches save',
  modified: 'Changed on disk',
  replaced: 'File replaced',
  missing: 'File missing',
  unavailable: 'Disk unverified',
  checking: 'Checking disk…',
}

function ReviewDiskStatus({ path }: { path: string }) {
  const disk = useContext(DiskReview)
  const ready = disk?.path === path && !disk.busy
  const ensure = useEffectEvent((signal: AbortSignal) => disk?.ensure(signal))
  useLayoutEffect(() => {
    if (!ready) return
    const controller = new AbortController()
    ensure(controller.signal)
    return () => controller.abort()
  }, [ready, path])
  return <> · {diskLabels[ready && disk.baseline ? disk.baseline : 'unavailable']}</>
}

function ReviewBody({ id, relativePath, ...review }: AccessWorkspace & ReviewProps) {
  const { path, selection, block, text, dirty, jump } = review
  const [providers, setProviders] = useState<Awaited<ReturnType<typeof checkWorkspace>>>()

  useEffect(() => {
    let cancelled = false
    async function check() {
      if (cancelled) return
      const result = await checkWorkspace({ id, path, relativePath })
      if (!cancelled) setProviders(result)
    }
    queueMicrotask(check)
    return () => { cancelled = true }
  }, [id, path, relativePath])

  const summary = useId()
  const count = block.endLine - selection.line + 1
  const warnings = selection.warnings()
  const manual = providers && !warnings.length
  const bytes = useMemo(() => new TextEncoder().encode(selection.source).length, [selection.source])
  return <>
    <div role="status" className="review-heading">
      <FileIcon name="file" />
      {providers === undefined ? 'Checking local policy…' : providers === null ? 'Unable to verify AI access.' : 'Selection review'}
    </div>
    <div id={summary} className="review-summary">
      <div aria-live="polite">No automatic sharing{dirty && ' · Unsaved changes'}
        {dirty === false && providers && <ReviewDiskStatus path={path} />}
      </div>
      <div>L{selection.line}{count > 1 && '–' + block.endLine} · <span>{bytes} UTF-8 bytes (LF)</span>
        {' · '}<span>{count} {count === 1 ? 'line' : 'lines'}</span>
      </div>
    </div>
    {warnings.length > 0 && <div className="selection-warning">Possible sensitive text. Provider explanations blocked.</div>}
    <div className="review-route" role="group" aria-describedby={summary} aria-label={manual ? 'Manual handoff' : 'Source inspection'}>
      <ContextDisclosure block={block} text={text} className="source-review" label="Review source" region="Source review">
        <SourceReview warnings={warnings} source={selection.source} line={selection.line} jump={jump} />
        <ExcludedRanges selection={selection} block={block} path={path} text={text} jump={jump} />
        {manual && <ManualHandoff selection={selection} jump={jump}
          workspace={{ id, path, relativePath }} />}
      </ContextDisclosure>
      {manual && <span>for manual handoff</span>}
    </div>
    {providers && <div className="provider-policy">
      <OpenCodeGoDetails workspace={{ id, path, relativePath }} selection={selection} dirty={dirty} jump={jump} />
      <details className="go-automatic">
        <summary onClick={revealFirst}>Automatic access</summary>
        <dl aria-label="Automatic access in this build">{providers.map(({ name, status }) =>
          <div key={name}><dt>{name}</dt><dd>{status}</dd></div>)}</dl>
      </details>
    </div>}
    <div className="review-note">This check grants no permissions.</div>
  </>
}

export function AccessReview({ id, relativePath, ...review }: AccessWorkspace & ReviewProps) {
  const { path } = review
  return <ContextDisclosure key={JSON.stringify([id, path, relativePath])} block={review.block} text={review.text}
    className="access-review" label="Review AI access" region="AI access">
    <ReviewBody {...review} id={id} relativePath={relativePath} />
  </ContextDisclosure>
}
