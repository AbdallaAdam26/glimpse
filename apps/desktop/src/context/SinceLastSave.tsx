import { useReaderPreferences } from '../useReaderSettings'
import { useEffect, useState } from 'react'
import { ContextDisclosure } from './ContextDisclosure'
import type { BlockContext } from '../editor/blockContext'
import type { blockChanges } from '../editor/blockChanges'
import { ChangedInsights, ChangedSentence } from './ChangedInsights'
import { ChangedEvidence } from './ChangedEvidence'

type Props = {
  path: string
  original: string
  current: string
  block: BlockContext
  jump: (line: number) => void
}

function Comparison({ path, original, current, block, jump }: Props) {
  const { sample } = useReaderPreferences()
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
  if (changes === null) return <p role="status">Can’t compare this block with the {sample ? 'original sample' : 'saved version'}.</p>
  const { added, removed, summaries, insights } = changes
  if (!added.length && !removed.length && !summaries && !insights) {
    return <p role="status">No added or removed source evidence in this block.</p>
  }
  return <>
    {insights && <ChangedInsights {...insights} jump={jump} />}
    <ChangedEvidence facts={added} jump={jump} />
    <ChangedEvidence facts={removed} />
    {summaries && <div className="changed-summaries">
      <ChangedSentence row={summaries.saved} />
      <ChangedSentence row={summaries.current} jump={jump} />
    </div>}
  </>
}

export function SinceLastSave(props: Props) {
  const label = useReaderPreferences().sample ? 'Changes from original' : 'Since last save'
  return <ContextDisclosure className="block-changes" block={props.block} text={props.current} original={props.original}
    label={label} region={label}>
    <Comparison {...props} />
  </ContextDisclosure>
}
