import { invoke } from '@tauri-apps/api/core'
import { useState } from 'react'
import type { Change, GitStatus } from '../tools/useGit'
import { command } from '../shortcuts'
import { Button, Dialog, IconButton } from '../ui/controls'
import { FileMark, Icon } from '../ui/icons'
import { fileName } from '../useDocument'
import { Menu, type MenuItem } from './Menu'
import { NameField } from './NameField'

const letters = { added: 'A', modified: 'M', deleted: 'D', conflict: '!' } as const
const words = { added: 'New', modified: 'Changed', deleted: 'Deleted', conflict: 'Has a conflict' } as const

/** What changed since the last commit, and what to do with it. */
export function Changes({ folder, status, problem, unsaved, unsavedIn, onOpen, onTrash, onDone, onTell }: {
  folder: string; status: GitStatus | null | undefined; problem: string
  /** How many open files aren't saved, since Git only sees what is on disk. */
  unsaved: number
  unsavedIn: (relativePath: string) => number
  onOpen: (change: Change) => void
  /** Answers with what went wrong, if anything did. */
  onTrash: (relativePath: string) => Promise<string | undefined>
  /** Files on disk may be different now. */
  onDone: () => Promise<void>
  onTell: (text: string, failed?: boolean) => void
}) {
  const [message, setMessage] = useState('')
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set())
  const [working, setWorking] = useState('')
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[]; label: string }>()
  const [naming, setNaming] = useState(false)
  const [undoing, setUndoing] = useState<Change>()

  async function act(name: string, failed: string, action: () => Promise<unknown>) {
    if (working) return false
    setWorking(name)
    try {
      await action()
      return true
    } catch (reason) {
      onTell(failed + ' ' + String(reason), true)
      return false
    } finally {
      await onDone()
      setWorking('')
    }
  }

  if (problem) return <section className="side-panel" aria-label="Changes"><p className="side-note" role="alert">{problem}</p></section>
  if (status === undefined) return <section className="side-panel" aria-label="Changes"><p className="side-note" role="status">Looking…</p></section>
  if (!status) return <section className="side-panel" aria-label="Changes">
    <div className="side-fields">
      <p>This folder doesn’t keep a history of its changes yet.</p>
      <Button disabled={!!working} onClick={() => void act('start', 'Couldn’t start Git.', () => invoke('git_start', { id: folder }))}>Start with Git</Button>
    </div>
  </section>

  const { branch, upstream, ahead, behind, changes } = status
  const chosen = changes.filter(({ relativePath, kind }) => kind !== 'conflict' && !left.has(relativePath))

  async function commit() {
    if (!message.trim() || !chosen.length) return
    const text = message.trim()
    if (await act('commit', 'Couldn’t commit.', () => invoke('git_commit', { id: folder, message: text, paths: chosen.map(({ relativePath }) => relativePath) }))) {
      setMessage('')
      onTell('Committed ' + chosen.length + (chosen.length === 1 ? ' file.' : ' files.'))
    }
  }
  const change = (name: string, create: boolean) => act('switch', 'Couldn’t switch.', () => invoke('git_switch', { id: folder, name, create }))

  async function branches(button: HTMLElement) {
    const { left: x, bottom } = button.getBoundingClientRect()
    try {
      const list = await invoke<Array<{ name: string; current: boolean }>>('git_branches', { id: folder })
      setMenu({ x, y: bottom + 4, label: 'Branches', items: [
        { label: 'New branch…', run: () => setNaming(true) }, 'line',
        ...list.slice(0, 30).map(({ name, current }) => ({ label: name, hint: current ? 'now' : undefined, run: () => { if (!current) void change(name, false) } })),
      ] })
    } catch (reason) {
      onTell(String(reason), true)
    }
  }

  return <section className="side-panel" aria-label="Changes">
    <div className="branch-row">
      {naming ? <NameField label="Name of the new branch" initial="" onCancel={() => setNaming(false)} onName={async name => {
        setNaming(false)
        await change(name, true)
        return undefined
      }} /> : <button type="button" className="branch-name" title="Switch branches" disabled={!!working} onClick={event => void branches(event.currentTarget)}>
        <Icon name="branch" size={14} /><span>{branch ?? 'No branch'}</span><Icon name="down" size={12} /></button>}
      {upstream && <IconButton icon="pull" label={behind ? 'Pull ' + behind + ' new' : 'Pull'} data-count={behind || undefined} disabled={!!working}
        onClick={() => void act('pull', 'Couldn’t pull.', () => invoke('git_sync', { id: folder, push: false }))} />}
      <IconButton icon="push" label={!upstream ? 'Push this branch for the first time' : ahead ? 'Push ' + ahead + (ahead === 1 ? ' commit' : ' commits') : 'Push'}
        data-count={ahead || undefined} disabled={!!working || upstream && !ahead}
        onClick={() => void act('push', 'Couldn’t push.', () => invoke('git_sync', { id: folder, push: true })).then(done => { if (done) onTell('Pushed.') })} />
    </div>
    {changes.length > 0 && <div className="side-fields">
      <textarea aria-label="What changed" placeholder="What changed, and why" rows={2} value={message} onChange={event => setMessage(event.target.value)}
        onKeyDown={event => { if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) { event.preventDefault(); void commit() } }} />
      <Button primary disabled={!!working || !message.trim() || !chosen.length} title={'Commit (' + command + '⏎)'} onClick={() => void commit()}>
        {working === 'commit' ? 'Committing…' : 'Commit ' + chosen.length + (chosen.length === 1 ? ' file' : ' files')}</Button>
      {unsaved > 0 && <p className="quiet">{unsaved === 1 ? 'One open file isn’t' : unsaved + ' open files aren’t'} saved, so those edits won’t be included.</p>}
    </div>}
    {!changes.length && <p className="side-note">Nothing has changed since the last commit.</p>}
    <ul className="side-list" aria-label="Changed files">
      {changes.map(item => {
        const { relativePath, kind } = item
        const slash = relativePath.lastIndexOf('/')
        return <li key={relativePath} className="side-row">
          <input type="checkbox" aria-label={'Include ' + relativePath} disabled={kind === 'conflict'} checked={kind !== 'conflict' && !left.has(relativePath)}
            onChange={event => {
              const next = new Set(left)
              if (event.target.checked) next.delete(relativePath)
              else next.add(relativePath)
              setLeft(next)
            }} />
          <button type="button" title={relativePath} disabled={kind === 'deleted'} onClick={() => onOpen(item)}>
            <FileMark name={relativePath} /><span>{relativePath.slice(slash + 1)}</span><small>{relativePath.slice(0, Math.max(0, slash))}</small></button>
          <button type="button" className="more" aria-label={'Undo changes to ' + fileName(relativePath)} title="Undo these changes" onClick={() => setUndoing(item)}><Icon name="undo" size={13} /></button>
          <b data-kind={kind} title={words[kind]}>{letters[kind]}</b>
        </li>
      })}
    </ul>
    {(status.hidden > 0 || status.truncated) && <p className="side-note">
      {status.truncated ? 'There are more changes than fit here.' : status.hidden + ' more changed in files Glimpse doesn’t list. They won’t be committed here.'}</p>}
    {menu && <Menu label={menu.label} at={menu} items={menu.items} onClose={() => setMenu(undefined)} />}
    {undoing && <Dialog label="Undo changes" className="confirm" onClose={() => setUndoing(undefined)}>
      <h2>{undoing.kind === 'added' ? 'Remove ' + fileName(undoing.relativePath) + '?' : 'Undo every change to ' + fileName(undoing.relativePath) + '?'}</h2>
      <p>{undoing.kind === 'added' ? (unsavedIn(undoing.relativePath) ? 'Edits you haven’t saved will be lost. ' : '') + 'It has never been committed. It goes to the Trash.' : 'It goes back to how it was in the last commit. This can’t be undone.'}</p>
      <div><Button autoFocus onClick={() => setUndoing(undefined)}>Cancel</Button>
        <Button primary onClick={() => {
          setUndoing(undefined)
          const { kind, relativePath } = undoing
          void act('restore', 'Couldn’t undo that.', async () => {
            // Git may already have been told to add it, and has to forget that too.
            if (kind !== 'added' || !await onTrash(relativePath)) await invoke('git_restore', { id: folder, relativePath })
          })
        }}>{undoing.kind === 'added' ? 'Remove' : 'Undo changes'}</Button></div>
    </Dialog>}
  </section>
}
