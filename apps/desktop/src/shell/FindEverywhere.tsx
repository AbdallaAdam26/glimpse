import { invoke } from '@tauri-apps/api/core'
import { useEffect, useRef, useState } from 'react'
import { Button, IconButton } from '../ui/controls'
import { FileMark, Icon } from '../ui/icons'
import type { Target } from '../useDocument'
import { around, type Everything, type FoundFile, type Match } from './matches'

export type SearchQuery = { text: string; replacement: string; matchCase: boolean; wholeWord: boolean; regex: boolean; include: string }
export const noQuery: SearchQuery = { text: '', replacement: '', matchCase: false, wholeWord: false, regex: false, include: '' }

const options = [['matchCase', 'Aa', 'Match case'], ['wholeWord', 'W', 'Whole word'], ['regex', '.*', 'Regular expression']] as const

/** Finds text in every file, and shows what replacing it would do before anything changes. */
export function FindEverywhere({ folder, query, turn, onQuery, onOpen, onReplace }: {
  folder: string; query: SearchQuery
  /** Goes up when files changed, so the list is read again. */
  turn: number
  onQuery: (query: SearchQuery) => void
  onOpen: (path: string, target: Target) => void
  onReplace: (files: FoundFile[]) => Promise<boolean>
}) {
  const [found, setFound] = useState<{ key: string; result: Everything }>()
  const [error, setError] = useState('')
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const [replacing, setReplacing] = useState(!!query.replacement)
  const [working, setWorking] = useState(false)
  const [again, setAgain] = useState(0)
  const field = useRef<HTMLInputElement>(null)
  const key = JSON.stringify({ ...query, replacing })

  useEffect(() => { field.current?.focus(); field.current?.select() }, [])
  useEffect(() => {
    setError('')
    if (!query.text) return setFound(undefined)
    let live = true
    const timer = setTimeout(() => {
      invoke<Everything>('find_everywhere', { id: folder, query }).then(
        result => { if (live) setFound({ key, result }) }, reason => { if (live) { setFound(undefined); setError(String(reason)) } })
    }, 250)
    return () => { live = false; clearTimeout(timer) }
  }, [folder, key, turn, again])

  const set = (change: Partial<SearchQuery>) => onQuery({ ...query, ...change })
  const files = found?.result.files ?? []
  const count = files.reduce((sum, file) => sum + file.matches.length, 0)
  const fresh = found?.key === key

  async function replace(list: FoundFile[]) {
    if (!fresh || working) return
    setWorking(true)
    if (await onReplace(list)) setAgain(again => again + 1)
    setWorking(false)
  }
  function line(file: FoundFile, match: Match) {
    const { before, match: text, after } = around(match)
    return <li key={match.line + ':' + match.from}>
      <button type="button" className="match" title={'Line ' + match.line} onClick={() => onOpen(file.relativePath, { line: match.line, column: match.from + 1 })}>
        <code>{before}<mark data-old={replacing || undefined}>{text}</mark>{replacing && <ins>{match.replacement}</ins>}{after}</code>
      </button>
      {replacing && <button type="button" className="more" aria-label={'Replace on line ' + match.line} disabled={!fresh}
        onClick={() => void replace([{ ...file, matches: [match] }])}><Icon name="replace" size={13} /></button>}
    </li>
  }

  return <section className="side-panel" aria-label="Search all files">
    <div className="side-fields">
      <div className="find-field">
        <input ref={field} autoFocus aria-label="Search all files" placeholder="Search all files" value={query.text} spellCheck={false} autoComplete="off"
          onChange={event => set({ text: event.target.value })} />
        {options.map(([name, sign, label]) => <button key={name} type="button" className="find-option" aria-label={label} title={label}
          aria-pressed={query[name]} onClick={() => set({ [name]: !query[name] })}>{sign}</button>)}
      </div>
      {replacing ? <div className="find-field">
        <input autoFocus aria-label="Replace with" placeholder="Replace with" value={query.replacement} spellCheck={false} autoComplete="off"
          onChange={event => set({ replacement: event.target.value })} />
        <IconButton icon="close" label="Stop replacing" onClick={() => { setReplacing(false); set({ replacement: '' }) }} />
      </div> : <button type="button" className="text-button" onClick={() => setReplacing(true)}>Replace…</button>}
      <div className="find-field">
        <input aria-label="Only in" placeholder="Only in, such as src, .ts" value={query.include} spellCheck={false} autoComplete="off"
          onChange={event => set({ include: event.target.value })} />
      </div>
      {replacing && count > 0 && <Button primary disabled={!fresh || working} onClick={() => void replace(files)}>
        {query.replacement ? 'Replace ' + count + ' in' : 'Remove ' + count + ' from'} {files.length} {files.length === 1 ? 'file' : 'files'}</Button>}
    </div>
    <p className="side-note" role="status">
      {error || (!query.text ? '' : !found ? 'Searching…' : !count ? 'Nothing found.'
        : count + (count === 1 ? ' match in ' : ' matches in ') + files.length + (files.length === 1 ? ' file' : ' files') + (found.result.truncated ? '. There are more, so narrow it down.' : ''))}
      {!!found?.result.skipped && ' ' + found.result.skipped + ' large or unreadable files were skipped.'}
    </p>
    <ul className="side-list">
      {files.map(file => {
        const slash = file.relativePath.lastIndexOf('/')
        const shut = closed.has(file.relativePath)
        return <li key={file.relativePath}>
          <div className="side-row">
            <button type="button" aria-expanded={!shut} title={file.relativePath} onClick={() => setClosed(previous => {
              const next = new Set(previous)
              if (!next.delete(file.relativePath)) next.add(file.relativePath)
              return next
            })}><FileMark name={file.relativePath} /><span>{file.relativePath.slice(slash + 1)}</span><small>{file.relativePath.slice(0, Math.max(0, slash))}</small></button>
            {replacing ? <button type="button" className="more" aria-label={'Replace all in ' + file.relativePath.slice(slash + 1)} disabled={!fresh}
              onClick={() => void replace([file])}><Icon name="replace" size={13} /></button> : <small>{file.matches.length}</small>}
          </div>
          {!shut && <ul>{file.matches.slice(0, 200).map(match => line(file, match))}</ul>}
        </li>
      })}
    </ul>
  </section>
}
