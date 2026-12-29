import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { isTauri } from '@tauri-apps/api/core'
import { useThemeFiles } from './useThemeFiles'
import { Fields } from './Fields'
import { Sample } from './Sample'
import { fields, hex, labels, palettes, variables, type Settings } from './palette'
import { startingPoint, startingPoints } from './startingPoints'
import { useDraft } from './useDraft'
import { useTheme } from './useTheme'
import './studio.css'

type Props = {
  saved: Settings
  status: 'loading' | 'fallback' | 'ready'
  sample: boolean
  close: () => void
  apply: (next: Settings) => Promise<void>
}

export function Studio({ saved, status, sample, close, apply }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [query, setQuery] = useState('')
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [comparing, setComparing] = useState(false)
  const draft = useDraft(saved)
  const { current } = draft
  const preview = comparing ? saved : current
  const { colors, styles, theme, issues } = useTheme(preview)
  const files = useThemeFiles(current, theme, next => {
    draft.change(next)
    setFailed(false)
    setQuery('')
  })
  const locked = saving || !!files.pending
  const busy = locked || status === 'loading' || comparing
  const invalid = (['dark', 'light'] as const).flatMap(mode => fields
    .filter(key => current[mode][key] !== undefined && !hex(current[mode][key]))
    .map(key => mode + ' ' + labels[key]))
  const options = startingPoints[theme]
  const point = startingPoint(theme, preview[theme])

  useLayoutEffect(() => { dialog.current!.showModal() }, [])

  function dismiss() {
    dialog.current?.close()
    close()
  }

  async function save() {
    files.clear()
    setSaving(true)
    setFailed(false)
    try {
      await apply(current)
      dismiss()
    } catch {
      setFailed(true)
      setSaving(false)
    }
  }

  return <dialog id="appearance" aria-labelledby="studio-title" ref={dialog}
    onCancel={event => { event.preventDefault(); if (!locked) dismiss() }}
    onKeyDown={event => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.nativeEvent.isComposing) return
      if (event.target instanceof HTMLInputElement && event.target.type === 'search') return
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      event.preventDefault()
      if (busy) return
      if (event.shiftKey || key === 'y') draft.redo()
      else draft.undo()
    }}>
    {sample && <Sample />}
    <div className="studio" style={variables(palettes[theme]) as CSSProperties}>
      <header>
        <h2 id="studio-title">Appearance</h2>
        <button className="studio-compare" disabled={locked || current === saved}
          title={comparing ? 'Return to the draft preview' : 'Compare with the applied appearance'}
          onClick={() => setComparing(!comparing)}>
          {comparing ? 'Show draft' : 'Compare'}
        </button>
        <button disabled={busy || !draft.canUndo} onClick={draft.undo}>Undo</button>
        <button disabled={busy || !draft.canRedo} onClick={draft.redo}>Redo</button>
      </header>
      <div className="studio-mode" role="group" aria-label="Color mode">
        {(['dark', 'light', 'system'] as const).map(mode =>
          <button key={mode} aria-pressed={preview.mode === mode} disabled={busy}
            onClick={() => { if (mode !== current.mode) draft.change({ ...current, mode }) }}>
            {mode[0].toUpperCase() + mode.slice(1)}
          </button>)}
      </div>
      <div className="studio-base">
        <span aria-live="polite">{comparing ? 'Applied' : point?.name ?? 'Custom'} · {theme} palette</span>
        {isTauri() && <button disabled={busy} onClick={event => files.run('vscode', event.currentTarget)}
          title={`Preview supported colors and token styles in the ${theme} palette. Strict JSON up to 256 KiB. Includes are ignored.`}>
          Import VS Code theme
        </button>}
      </div>
      <div className="studio-tools">
        <select aria-label="Palette starting point" title={`Replace only the ${theme} draft colors`}
          disabled={busy} value={point?.name ?? ''} onChange={event => {
            const next = options.find(option => option.name === event.target.value)
            if (next) draft.change({ ...current, [theme]: next.colors })
          }}>
          {!point && <option disabled value="">Custom</option>}
          {options.map(({ name }) => <option key={name} value={name} label={name} />)}
        </select>
        <input type="search" disabled={locked} placeholder="Search colors and styles" aria-label="Search colors and styles"
          value={query} onChange={event => setQuery(event.target.value)} />
      </div>
      {status === 'loading' ? <p role="status">Loading…</p> :
        <Fields inert={locked || comparing} colors={colors} values={preview[theme]} theme={theme} query={query}
          styles={styles ?? {}} changeStyle={(key, value) => draft.style(theme, key, value)}
          finish={draft.finish} change={(key, value) => draft.color(theme, key, value)} />}
      <div className="studio-notices">
        {saving && <p role="status">Saving…</p>}
        {files.pending && <p role="status">{files.pending === 'export' ? 'Exporting…' : 'Importing…'}</p>}
        {!comparing && files.notice && <p role={files.notice.failed ? 'alert' : 'status'}>{files.notice.message}</p>}
        {!comparing && failed && <p role="alert">Couldn’t save. Apply again to retry or cancel to revert.</p>}
        {!comparing && invalid.length > 0 && <p role="alert" id="hex-error">Use #RRGGBB for {invalid.join(', ')}.</p>}
        {issues.length > 0 && <details>
          <summary><span role="status">Low contrast · {issues.length} {issues.length === 1 ? 'pair' : 'pairs'}</span></summary>
          {issues.map(issue => <div key={issue}>{issue}</div>)}
        </details>}
        {status === 'fallback' && <p role="status">Couldn’t load appearance. Using defaults.</p>}
      </div>
      <footer>
        {isTauri() && <div className="theme-files" role="group" aria-label="Theme files">
          <button disabled={busy} onClick={event => files.run('import', event.currentTarget)}>Import theme</button>
          <button disabled={busy || !!invalid.length} title="Export the draft without applying it"
            onClick={event => files.run('export', event.currentTarget)}>Export theme</button>
        </div>}
        <button disabled={locked} onClick={dismiss}>Cancel</button>
        <button className="apply" disabled={busy || !!invalid.length} onClick={save}>Apply</button>
      </footer>
    </div>
  </dialog>
}
