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
  if (!changes.added.length && !changes.removed.length) return <p role="status">No added or removed source evidence in this block.</p>
  return <>
    <ChangedEvidence facts={changes.added} jump={jump} />
    <ChangedEvidence facts={changes.removed} />
  </>
}

export function SinceLastSave(props: Props) {
  return <ContextDisclosure className="block-changes" block={props.block} text={props.current} original={props.original}
    label="Since last save" region="Since last save">
    <Comparison {...props} />
  </ContextDisclosure>
}
