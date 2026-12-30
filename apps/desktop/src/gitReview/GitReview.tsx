import { useMemo, useState } from 'react'
import { invoke } from '@tauri-apps/api/core'
import { changes } from './changes'
import './gitReview.css'

type Props = { path: string; buffer: string; dirty: boolean }
type Snapshot = { branch: string | null; commit: string | null; text: string | null }

function Result({ snapshot, buffer }: { snapshot: Snapshot; buffer: string }) {
  const { branch, commit, text } = snapshot
  const delta = useMemo(() => changes(text ?? '', buffer), [text, buffer])
  const count = delta ? delta.added + delta.removed : 0
  return <>
    <div className="git-summary" role="status">
      <strong>
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4">
          <circle cx="4" cy="12" r="2" /><circle cx="12" cy="4" r="2" /><path d="M4 2v8c0-4 8 0 8-4" />
        </svg>
        <bdi title={branch ?? undefined}>{branch ?? 'Detached HEAD'}</bdi>
      </strong>
      {commit ? <code title={commit}>{commit.slice(0, 10)}</code> : 'No commits yet'}
      {text === null && <span>File absent from HEAD</span>}
      {text === buffer ? <span>Editor matches HEAD</span>
        : !delta ? <span>Too large for an inline comparison.</span>
        : <span className="git-count">{delta.added} added · {delta.removed} removed</span>}
    </div>
    {delta && count > 0 && <>
      <p className="git-legend"><span>− HEAD</span><span>+ Editor</span>{count > delta.rows.length && 'First 200 changed lines'}</p>
      <pre className="git-lines" tabIndex={0} aria-label="Changed lines, HEAD compared with editor">
        {delta.rows.map(row => <span key={row.side + row.line} data-side={row.side}>
          <small>{row.side === 'HEAD' ? '−' : '+'} {row.line}</small>
          <bdi>{row.text}{row.ending !== 'LF' && <small> ⟨{row.ending}⟩</small>}</bdi>
        </span>)}
      </pre>
    </>}
  </>
}

export function GitReview({ path, buffer, dirty }: Props) {
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function compare() {
    if (busy) return
    setBusy(true)
    setSnapshot(undefined)
    setError('')
    try {
      setSnapshot(await invoke<Snapshot>('compare_active_git', { expectedPath: path }))
    } catch (reason) {
      setError(typeof reason === 'string' ? reason : 'Could not read local Git history.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="git-review" aria-label="Local Git comparison">
    <div className="git-tools">
      <p className="lifetime">Read-only · Compare <bdi>{path.split(/[\\/]/).pop()}</bdi> with HEAD.{dirty && ' Includes unsaved edits.'}</p>
      <button type="button" className="action restore" aria-disabled={busy} onClick={compare}>
        {busy ? 'Comparing…' : snapshot ? 'Refresh comparison' : 'Compare with HEAD'}
      </button>
    </div>
    {error && <p role="alert">{error}</p>}
    {snapshot && <Result snapshot={snapshot} buffer={buffer} />}
  </section>
}
