import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { isTauri } from '@tauri-apps/api/core'
import { useThemeFiles } from './useThemeFiles'
import { ColorMode } from './ColorMode'
import { usePaletteLayout } from './usePaletteLayout'
import { ThemePreviews } from './ThemePreviews'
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
  const search = useRef<HTMLInputElement>(null)
  const undo = useRef<HTMLButtonElement>(null)
  const redo = useRef<HTMLButtonElement>(null)
  const applyButton = useRef<HTMLButtonElement>(null)
  const [query, setQuery] = useState('')
  const showCards = usePaletteLayout(dialog) && !query.trim()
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

  function history(action: 'undo' | 'redo') {
    const active = document.activeElement
    const field = active?.closest('.color-field')?.querySelector<HTMLInputElement>('input[type=text]')
    flushSync(draft[action])
    if (active?.isConnected && !active.matches(':disabled')) return
    if (field?.isConnected) field.focus()
    else (action === 'undo' ? redo : undo).current?.focus()
  }

  useLayoutEffect(() => {
    if (failed && document.activeElement === document.body) applyButton.current?.focus()
  }, [failed])

  function dismiss() {
    dialog.current?.close()
    flushSync(close)
    if (document.activeElement === document.body && !document.querySelector('dialog[open]')) {
      document.querySelector<HTMLButtonElement>('button[aria-controls="reading"]')?.focus({ preventScroll: true })
    }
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
      const key = event.key.toLowerCase()
      if (key === 'f' && !event.shiftKey) {
        event.preventDefault()
        search.current?.focus()
        search.current?.select()
        return
      }
      if (event.target === search.current) return
      if (key !== 'z' && key !== 'y') return
      event.preventDefault()
      if (busy) return
      history(event.shiftKey || key === 'y' ? 'redo' : 'undo')
    }}>
    {sample && <Sample />}
    <div className="studio" style={variables(palettes[theme]) as CSSProperties}>
      <header>
        <h2 id="studio-title">Appearance</h2>
        <button className="studio-compare" disabled={locked || current === saved}
          title={comparing ? 'Return to the draft preview' : 'Compare with the applied appearance'}
          onClick={event => {
            event.currentTarget.focus({ preventScroll: true })
            setComparing(!comparing)
          }}>
          {comparing ? 'Show draft' : 'Compare'}
        </button>
        <button ref={undo} disabled={busy || !draft.canUndo} onClick={() => history('undo')} aria-label="Undo" title="Undo">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="M6 3 2 7l4 4M2 7h7a5 5 0 0 1 5 5" /></svg>
        </button>
        <button ref={redo} disabled={busy || !draft.canRedo} onClick={() => history('redo')} aria-label="Redo" title="Redo">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><path d="m10 3 4 4-4 4m4-4H7a5 5 0 0 0-5 5" /></svg>
        </button>
      </header>
      <ColorMode value={preview.mode} disabled={busy} change={mode => draft.change({ ...current, mode })} />
      <div className="studio-base">
        {isTauri() && (showCards || !comparing) && <button disabled={busy} onClick={event => files.run('vscode', event.currentTarget)}
          title={`Preview supported colors and token styles in the ${theme} palette. Strict JSON up to 256 KiB. Includes are ignored.`}>
          Import VS Code theme
        </button>}
        <span className={!showCards && !comparing ? 'palette-announcement' : undefined} aria-live="polite">
          {comparing ? 'Applied' : point?.name ?? 'Custom'} · {theme} palette
        </span>
        {!showCards && <select aria-label="Palette starting point" title={`Replace only the ${theme} draft colors`}
          disabled={busy} value={point?.name ?? ''} onChange={event => {
            const next = options.find(option => option.name === event.target.value)
            if (next) draft.change({ ...current, [theme]: next.colors })
          }}>
          {!point && <option disabled value="">Custom</option>}
          {options.map(({ name }) => <option key={name} value={name} label={name} />)}
        </select>}
      </div>
      <div className="studio-tools">
        <input ref={search} type="search" disabled={locked} placeholder="Search colors and styles" aria-label="Search colors and styles"
          aria-keyshortcuts="Control+F Meta+F" aria-description="Enter or Down focuses the first match. Up focuses the last."
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Escape') {
              event.preventDefault()
              if (locked || event.repeat) return
              if (query) setQuery('')
              else dismiss()
              return
            }
            if (busy || !query.trim() || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
            if (!['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return
            event.preventDefault()
            const results = dialog.current?.querySelectorAll<HTMLInputElement>('.color-field input[type=text]')
            if (!results?.length) return
            const field = results[event.key === 'ArrowUp' ? results.length - 1 : 0]
            field.focus()
            field.select()
          }}
          value={query} onChange={event => setQuery(event.target.value)} />
      </div>
      {status === 'loading' ? <p role="status">Loading…</p> :
        <Fields inert={locked || comparing} colors={colors} values={preview[theme]} theme={theme} query={query}
          styles={styles ?? {}} changeStyle={(key, value) => draft.style(theme, key, value)}
          finish={draft.finish} change={(key, value) => draft.color(theme, key, value)}>
          {showCards && <ThemePreviews theme={theme} selected={point?.name}
            choose={palette => draft.change({ ...current, [theme]: palette })} />}
        </Fields>}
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
        <button ref={applyButton} className="apply" disabled={busy || !!invalid.length} onClick={save}>Apply</button>
      </footer>
    </div>
  </dialog>
}
