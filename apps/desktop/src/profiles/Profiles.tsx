import { keySummary } from '../readingKeyLabels'
import { useLayoutEffect, useRef, useState, type Ref } from 'react'
import { blockTreatments, contextSides, cursorLabel, evidenceLabel, explainStyles, summaryPlacements, widthLabel } from '../readerSettings'
import { tabSummary } from '../tabWidths'
import { ConfirmHistory } from '../history/ConfirmHistory'
import type { useReaderSettings } from '../useReaderSettings'
import { capacity, loadProfiles, profileName, saveProfiles, type Profile } from './profileStore'
import { ImportReview } from './ImportReview'
import { useProfileFiles } from './useProfileFiles'
import './profiles.css'

type Props = Pick<ReturnType<typeof useReaderSettings>, 'settings' | 'save' | 'status'> & { close: () => void; backButton: Ref<HTMLButtonElement> }

export function Profiles({ settings, save, status, close, backButton }: Props) {
  const heading = useRef<HTMLHeadingElement>(null)
  const importer = useRef<HTMLButtonElement>(null)
  const newName = useRef<HTMLInputElement>(null)
  const saved = useRef<HTMLSelectElement>(null)
  const [data, setData] = useState<Awaited<ReturnType<typeof loadProfiles>>>()
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const files = useProfileFiles()
  const busy = saving || !!files.pending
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
    heading.current?.focus()
    reload()
  }, [])

  useLayoutEffect(() => {
    if (files.preview || error) {
      heading.current?.closest('dialog')?.scrollTo(0, 0)
      heading.current?.focus()
    }
  }, [files.preview, error])

  async function write(next: Profile[], added?: string) {
    if (!data || busy) return
    setSaving(true)
    try {
      setData(await saveProfiles(data.revision, next))
      if (confirm === 'Delete') setSelection('')
      if (added) {
        setSelection(added)
        if (files.preview) files.dismiss(added)
        else setInput('')
      }
      requestAnimationFrame(() => (saved.current ?? newName.current)?.focus())
    } catch {
      setData(undefined)
      setError('Couldn’t save profiles. They may have changed. Reload and review before retrying.')
    } finally {
      setSaving(false)
      setConfirm(undefined)
    }
  }

  function back() {
    if (busy) return
    if (files.preview) {
      files.dismiss()
      requestAnimationFrame(() => (full ? saved : importer).current?.focus())
    } else close()
  }

  return <>
    <div className="profile-heading">
      <h2 tabIndex={-1} ref={heading} id="profiles-title">{files.preview ? 'Import profile' : 'Reading profiles'}</h2>
      <button ref={backButton} className="action" disabled={busy} onClick={back}>{files.preview ? 'Cancel' : 'Back'}</button>
    </div>
    {error ? <>
      <p role="alert">{error}</p>
      <button className="action" onClick={reload}>Reload profiles</button>
    </> : !data ? <p role="status">Loading profiles…</p>
      : files.preview ? <ImportReview profile={files.preview} profiles={profiles} input={files.input} rename={files.rename}
          busy={busy} add={profile => void write([...profiles, profile], profile.name)} />
      : <>
          <p>Save Reading settings locally. The default level applies on next open.</p>
          {selected && <section>
            <label>Saved profile
              <select ref={saved} value={selected.name} disabled={busy} onChange={e => setSelection(e.target.value)}>
                {profiles.map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
              </select>
            </label>
            <div className="profile-facts" key={selected.name} role="region" aria-label="Saved settings" tabIndex={0}>
              <span>{selected.name} · Level {selected.settings.defaultLevel} · {selected.settings.fontSize} px</span>
              <span>Reading keys · {keySummary(selected.settings.readingKeys)}</span>
              <span>Preview lines · {selected.settings.previewLines}</span>
              <span>Symbol breadcrumbs · {selected.settings.symbolBreadcrumbs ? 'On' : 'Off'}</span>
              <span>Summary placement · {summaryPlacements[selected.settings.summaryPlacement]} {!selected.settings.blockSummaries && ' (summaries off)'}</span>
              <span>Trade-off hints · {selected.settings.tradeoffHints ? 'On' : 'Off'}</span>
              <span>Evidence rows · {evidenceLabel(selected.settings.evidenceRows)}</span>
              <span>Explain style · {explainStyles[selected.settings.explainStyle]}</span>
              <span>Context side · {contextSides[selected.settings.contextSide]}</span>
              <span>Explanation size · {selected.settings.explanationSize} px</span>
              <span>Peek insights · {selected.settings.peekInsights ? 'On' : 'Off'}</span>
              <span>Block treatment · {blockTreatments[selected.settings.blockTreatment]}</span>
              <span>Auto-close pairs · {selected.settings.smartPairs ? 'On' : 'Off'}</span>
              <span>Local completions · {selected.settings.localCompletions ? 'On' : 'Off'}</span>
              <span>Cursor appearance · {cursorLabel(selected.settings.display.cursorStyle)}</span>
              <span>Reading width · {widthLabel(selected.settings.display.readingWidth)}</span>
              <span>Tab widths · {tabSummary(selected.settings.display.tabWidths)}</span>
            </div>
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
                <input ref={newName} value={input} disabled={busy} autoComplete="off" aria-describedby="profile-hint"
                  aria-invalid={!!input && !!invalid} onChange={event => setInput(event.target.value)} />
              </label>
              <p id="profile-hint" aria-live="polite">{invalid && input ? invalid : 'Names are stored as plain text.'}</p>
              <button className="action" disabled={busy || !!invalid || status === 'loading'}>Save current</button>
            </form>}
          <footer>
            <div className="choices">
              <button ref={importer} className="action" disabled={busy || full} onClick={event => void files.choose(event.currentTarget)}>Import profile</button>
              {selected && <button className="action" disabled={busy} onClick={event => void files.choose(event.currentTarget, selected)}>Export selected</button>}
            </div>
            {selected && <p>Exports include the saved name and settings in plain text.</p>}
            {files.error && <p role="alert">{files.error}</p>}
            {(files.pending || files.message) && <p role="status">{files.pending || files.message}</p>}
          </footer>
      </>}
    {saving && <p role="status">Saving profiles…</p>}
    {confirm && selected && <ConfirmHistory title={confirm + ' “' + selected.name + '”?'}
      details={confirm === 'Replace' ? 'Replace this profile with your current Reading settings?' : 'Your current Reading settings will stay unchanged.'}
      label={confirm} danger={confirm === 'Delete'} busy={busy} cancel={() => setConfirm(undefined)}
      accept={() => void write(confirm === 'Delete' ? profiles.filter(p => p !== selected)
        : profiles.map(p => p === selected ? { name: p.name, settings } : p))} />}
  </>
}
