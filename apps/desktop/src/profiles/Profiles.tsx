import { useLayoutEffect, useRef, useState } from 'react'
import { ConfirmHistory } from '../history/ConfirmHistory'
import type { useReaderSettings } from '../useReaderSettings'
import { capacity, loadProfiles, profileName, saveProfiles, type Profile } from './profileStore'
import './profiles.css'

type Props = Omit<ReturnType<typeof useReaderSettings>, 'focus'> & { close: () => void }

export function Profiles({ settings, save, status, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [data, setData] = useState<Awaited<ReturnType<typeof loadProfiles>>>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [input, setInput] = useState('')
  const [selection, setSelection] = useState('')
  const [confirm, setConfirm] = useState<'Replace' | 'Delete'>()
  const profiles = data?.profiles ?? []
  const selected = profiles.find(p => p.name === selection) ?? profiles[0]
  const name = profileName(input)
  const full = profiles.length >= capacity
  const invalid = !name ? 'Use 1–40 characters without controls.'
    : profiles.some(p => p.name === name) ? 'Name already used. Select that profile above to replace it.' : ''

  function reload() {
    setError('')
    setSelection('')
    void loadProfiles().then(setData, () => setError('Couldn’t load reading profiles.'))
  }

  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    reload()
    return () => node.close()
  }, [])

  async function write(next: Profile[], added?: string) {
    if (!data || busy) return
    setBusy(true)
    try {
      setData(await saveProfiles(data.revision, next))
      if (confirm === 'Delete') setSelection('')
      if (added) {
        setSelection(added)
        setInput('')
      }
    } catch {
      setData(undefined)
      setError('Couldn’t save profiles. They may have changed. Reload and review before retrying.')
    } finally {
      setBusy(false)
      setConfirm(undefined)
    }
  }

  return <dialog id="profiles" ref={dialog} aria-labelledby="profiles-title"
    onCancel={event => { event.preventDefault(); if (!busy) close() }}>
    <div className="profile-heading">
      <h2 id="profiles-title">Reading profiles</h2>
      <button className="action" disabled={busy} onClick={close}>Back</button>
    </div>
    <p>Save Reading settings locally. Themes and source stay separate. The default level applies on next open.</p>
    {error ? <>
      <p role="alert">{error}</p>
      <button className="action" onClick={reload}>Reload profiles</button>
    </> : !data ? <p role="status">Loading profiles…</p> : <>
      {selected && <section>
        <label>Saved profile
          <select value={selected.name} disabled={busy} onChange={e => setSelection(e.target.value)}>
            {profiles.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
          </select>
        </label>
        <p aria-live="polite">{selected.name} · Level {selected.settings.defaultLevel} · {selected.settings.fontSize} px</p>
        <div className="choices">
          <button className="action danger" disabled={busy} onClick={() => setConfirm('Delete')}>Delete</button>
          <button className="action" disabled={busy || status === 'loading'} onClick={() => setConfirm('Replace')}>Replace</button>
          <button className="action" disabled={busy} onClick={() => { save(selected.settings); close() }}>Apply</button>
        </div>
      </section>}
      {full ? <p>12 profiles saved. Delete one to add another.</p> :
        <form onSubmit={event => {
          event.preventDefault()
          if (name && !invalid && status !== 'loading') void write([...profiles, { name, settings }], name)
        }}>
          <label>New profile name
            <input value={input} disabled={busy} autoComplete="off" aria-describedby="profile-hint"
              aria-invalid={!!input && !!invalid} onChange={event => setInput(event.target.value)} />
          </label>
          <p id="profile-hint" aria-live="polite">{invalid && input ? invalid : 'Names are stored as plain text.'}</p>
          <button className="action" disabled={busy || !!invalid || status === 'loading'}>Save current</button>
        </form>}
      {busy && <p role="status">Saving profiles…</p>}
    </>}
    {confirm && selected && <ConfirmHistory title={confirm + ' “' + selected.name + '”?'}
      details={confirm === 'Replace' ? 'Replace this profile with your current Reading settings?' : 'Your current Reading settings will stay unchanged.'}
      label={confirm} danger={confirm === 'Delete'} busy={busy} cancel={() => setConfirm(undefined)}
      accept={() => void write(confirm === 'Delete' ? profiles.filter(p => p !== selected)
        : profiles.map(p => p === selected ? { name: p.name, settings } : p))} />}
  </dialog>
}
