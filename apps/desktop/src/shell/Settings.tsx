import { invoke } from '@tauri-apps/api/core'
import { useState, type FormEvent } from 'react'
import type { AiStatus, Provider } from '../explain/ai'
import { clamp, limits, type Preferences } from '../preferences'
import { Button, Dialog, IconButton, Segmented, Switch } from '../ui/controls'

const providers = [{ value: 'go', label: 'OpenCode Go' }, { value: 'custom', label: 'Other' }] as const

function Connect({ status, onStatus }: { status: AiStatus | undefined; onStatus: () => Promise<void> }) {
  const [provider, setProvider] = useState<Provider>(status?.provider ?? 'go')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const saved = status?.provider === 'custom' ? status : undefined

  async function act(action: () => Promise<unknown>) {
    setWorking(true)
    setError('')
    try {
      await action()
      await onStatus()
    } catch (reason) {
      setError(String(reason))
    } finally {
      setWorking(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const text = (name: string) => String(data.get(name) ?? '').trim()
    // The key goes straight to the app's own process. It is never kept in page state or storage.
    void act(async () => {
      await invoke('ai_connect', { provider, baseUrl: text('baseUrl'), model: text('model'), key: text('key') })
      form.reset()
    })
  }

  if (status?.connected) return <div className="connected">
    <p><strong>{status.name}</strong><small>{status.model}</small></p>
    <Button disabled={working} onClick={() => void act(() => invoke('ai_disconnect'))}>Disconnect</Button>
    {error && <p className="failed" role="alert">{error}</p>}
  </div>

  return <form className="connect" onSubmit={submit}>
    <Segmented label="AI service" value={provider} options={providers} onChange={setProvider} />
    {provider === 'custom' && <>
      <label>Address<input name="baseUrl" required type="url" spellCheck={false} autoComplete="off"
        defaultValue={saved?.baseUrl} placeholder="https://api.example.com/v1" /></label>
      <label>Model<input name="model" required spellCheck={false} autoComplete="off" defaultValue={saved?.model} /></label>
      <p className="quiet">Works with any service that supports the OpenAI chat format, including a model running on this computer.</p>
    </>}
    <label>API key{provider === 'custom' && ' (leave empty for a local model)'}
      <input name="key" type="password" required={provider === 'go'} autoComplete="off" spellCheck={false} /></label>
    <Button primary type="submit" disabled={working}>{working ? 'Connecting…' : 'Connect'}</Button>
    {error && <p className="failed" role="alert">{error}</p>}
  </form>
}

export function Settings({ preferences, update, status, onStatus, scope, onAllow, tools, onClose }: {
  preferences: Preferences
  update: (change: Partial<Preferences>) => void
  status: AiStatus | undefined
  onStatus: () => Promise<void>
  /** What a permission covers right now: the open folder's or file's name. */
  scope: string | undefined
  onAllow: (allow: boolean) => void
  /** Whether the open folder's own programs may run. */
  tools?: { folder: string; on: boolean; allow: (on: boolean) => void }
  onClose: () => void
}) {
  const [low, high] = limits.fontSize
  const size = (by: number) => update({ fontSize: clamp('fontSize', preferences.fontSize + by) })
  return <Dialog label="Settings" className="settings" onClose={onClose}>
    <header><h2>Settings</h2><IconButton icon="close" label="Close" onClick={onClose} /></header>
    <section>
      <h3>AI explanations</h3>
      <Connect key={String(status?.connected)} status={status} onStatus={onStatus} />
      {status?.connected && scope && <Switch label={'Allow for ' + scope} checked={status.allowed} onChange={onAllow}
        detail="Sends the code you ask about, its file name and the lines that use it." />}
      <Switch label="Explain what I highlight" checked={preferences.autoExplain} onChange={autoExplain => update({ autoExplain })}
        detail="Off means AI runs only when you press Explain." />
    </section>
    <section>
      <h3>Code</h3>
      <div className="setting-row"><strong>Text size</strong>
        <div className="stepper">
          <button type="button" aria-label="Smaller text" disabled={preferences.fontSize <= low} onClick={() => size(-1)}>−</button>
          <output aria-live="polite">{preferences.fontSize}</output>
          <button type="button" aria-label="Larger text" disabled={preferences.fontSize >= high} onClick={() => size(1)}>+</button>
        </div>
      </div>
      <Switch label="Wrap long lines" checked={preferences.wrap} onChange={wrap => update({ wrap })} />
      <Switch label="Overview of the file" checked={preferences.map} onChange={map => update({ map })} detail="A small picture of the whole file, beside the code." />
      <Switch label="Save by itself" checked={preferences.autosave} onChange={autosave => update({ autosave })} detail="A moment after you stop typing." />
      {tools && <>
        <Switch label="Tidy up when I save" checked={preferences.formatOnSave} onChange={formatOnSave => update({ formatOnSave })}
          detail="Uses the project’s formatter when you press Save." />
        <Switch label="Show who changed a line" checked={preferences.authors} onChange={authors => update({ authors })} detail="From Git, at the end of the line you are on." />
        <Switch label={'Code tools for ' + tools.folder} checked={tools.on} onChange={tools.allow}
          detail="Runs language tools, Git and the terminal in this folder. Only for folders you trust." />
      </>}
    </section>
  </Dialog>
}
