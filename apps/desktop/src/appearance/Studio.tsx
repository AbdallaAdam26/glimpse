import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Fields } from './Fields'
import { Sample } from './Sample'
import { fields, hex, labels, palettes, variables, type Settings } from './palette'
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
  const draft = useDraft(saved)
  const { current } = draft
  const { colors, styles, theme, issues } = useTheme(current)
  const busy = saving || status === 'loading'
  const invalid = (['dark', 'light'] as const).flatMap(mode => fields
    .filter(key => current[mode][key] !== undefined && !hex(current[mode][key]))
    .map(key => mode + ' ' + labels[key]))
  const base = theme === 'dark' ? 'Midnight' : 'Porcelain'

  useLayoutEffect(() => { dialog.current!.showModal() }, [])

  function dismiss() {
    dialog.current?.close()
    close()
  }

  async function save() {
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
    onCancel={event => { event.preventDefault(); if (!saving) dismiss() }}
    onKeyDown={event => {
      if (busy || !(event.metaKey || event.ctrlKey) || event.altKey || event.nativeEvent.isComposing) return
      if (event.target instanceof HTMLInputElement && event.target.type === 'search') return
      const key = event.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      event.preventDefault()
      if (event.shiftKey || key === 'y') draft.redo()
      else draft.undo()
    }}>
    {sample && <Sample />}
    <div className="studio" style={variables(palettes[theme]) as CSSProperties}>
      <header>
        <h2 id="studio-title">Appearance</h2>
        <button disabled={busy || !draft.canUndo} onClick={draft.undo}>Undo</button>
        <button disabled={busy || !draft.canRedo} onClick={draft.redo}>Redo</button>
      </header>
      <div className="studio-mode" role="group" aria-label="Color mode">
        {(['dark', 'light', 'system'] as const).map(mode =>
          <button key={mode} aria-pressed={current.mode === mode} disabled={busy}
            onClick={() => { if (mode !== current.mode) draft.change({ ...current, mode }) }}>
            {mode[0].toUpperCase() + mode.slice(1)}
          </button>)}
      </div>
      <p className="studio-base">{base} · {theme} palette</p>
      <input type="search" disabled={saving} placeholder="Search colors and styles" aria-label="Search colors and styles"
        value={query} onChange={event => setQuery(event.target.value)} />
      {status === 'loading' ? <p role="status">Loading…</p> :
        <Fields inert={saving} colors={colors} values={current[theme]} theme={theme} query={query}
          styles={styles ?? {}} changeStyle={(key, value) => draft.style(theme, key, value)}
          finish={draft.finish} change={(key, value) => draft.color(theme, key, value)} />}
      <div className="studio-notices">
        {failed && <p role="alert">Couldn’t save. Apply again to retry or cancel to revert.</p>}
        {invalid.length > 0 && <p role="alert" id="hex-error">Use #RRGGBB for {invalid.join(', ')}.</p>}
        {issues.length > 0 && <details>
          <summary><span role="status">Low contrast · {issues.length} {issues.length === 1 ? 'pair' : 'pairs'}</span></summary>
          {issues.map(issue => <div key={issue}>{issue}</div>)}
        </details>}
        {status === 'fallback' && <p role="status">Couldn’t load appearance. Using defaults.</p>}
      </div>
      <footer>
        {saving && <span role="status">Saving…</span>}
        <button disabled={saving} onClick={dismiss}>Cancel</button>
        <button className="apply" disabled={busy || !!invalid.length} onClick={save}>Apply</button>
      </footer>
    </div>
  </dialog>
}
