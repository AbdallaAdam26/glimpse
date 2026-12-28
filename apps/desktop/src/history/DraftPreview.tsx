import { useState } from 'react'
import { Comparison } from '../recovery/Comparison'
import type { Snapshot } from './useLocalDraft'

type Props = {
  kind: 'checkpoint' | 'recovery'
  path: string
  snapshot: Snapshot
  buffer: string
  disabled: boolean
}

export function DraftPreview({ kind, path, snapshot, buffer, disabled }: Props) {
  const [comparing, compare] = useState(false)
  if (snapshot.text === null) return null
  const name = kind === 'checkpoint' ? 'Checkpoint' : 'Recovery draft'
  const id = kind + '-content'
  return <>
    <div className="checkpoint-info">
      <span>{new Date(snapshot.savedAt).toLocaleString()}</span>
      <button className="action" disabled={disabled || buffer === snapshot.text} aria-controls={id}
        onClick={() => compare(!comparing)}>{comparing ? 'Show preview' : 'Compare with editor'}</button>
    </div>
    {comparing ? <div className="checkpoint-diff" id={id}>
      <Comparison baseline={kind} path={path} disk={snapshot.text} buffer={buffer} />
    </div> : snapshot.text === '' ? <p id={id}>Empty {name.toLowerCase()}</p>
      : <pre id={id} tabIndex={0} aria-label={name + ' preview'}>{snapshot.text.replace(/\r\n?/g, '\n')}</pre>}
  </>
}
