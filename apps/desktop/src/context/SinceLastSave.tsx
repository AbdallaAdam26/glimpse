import { useEffect, useState } from 'react'
import { ContextDisclosure } from './ContextDisclosure'
import type { BlockContext } from '../editor/blockContext'
import type { blockChanges } from '../editor/blockChanges'
import { ChangedEvidence } from './ChangedEvidence'

type Props = {
  path: string
  original: string
  current: string
  block: BlockContext
  jump: (line: number) => void
}

function Comparison({ path, original, current, block, jump }: Props) {
  const [changes, setChanges] = useState<ReturnType<typeof blockChanges>>()
  useEffect(() => {
    let active = true
    import('../editor/blockChanges').then(({ blockChanges }) => {
      if (active) setChanges(blockChanges(path, original, current, block))
    }).catch(() => {
      if (active) setChanges(null)
    })
    return () => { active = false }
  }, [path, original, current, block])

  if (changes === undefined) return <p role="status">Comparing source evidence…</p>
  if (changes === null) return <p role="status">Can’t compare this block with the saved version.</p>
  const { added, removed, summaries } = changes
  if (!added.length && !removed.length && !summaries) {
    return <p role="status">No added or removed source evidence in this block.</p>
  }
  return <>
    <ChangedEvidence facts={added} jump={jump} />
    <ChangedEvidence facts={removed} />
    {summaries && <div className="changed-summaries">
      <div>
        <small>Saved · L{summaries.saved.line}</small>
        <span>{summaries.saved.text}</span>
      </div>
      <button className="action" onClick={() => jump(summaries.current.line)}
        aria-label={'Current summary · ' + summaries.current.text + ' · line ' + summaries.current.line}>
        <small>Current · L{summaries.current.line}</small>
        <span>{summaries.current.text}</span>
      </button>
    </div>}
  </>
}

export function SinceLastSave(props: Props) {
  return <ContextDisclosure className="block-changes" block={props.block} text={props.current} original={props.original}
    label="Since last save" region="Since last save">
    <Comparison {...props} />
  </ContextDisclosure>
}
