import type { Level } from './editor/reading'
import type { WorkspaceLevel } from './useWorkspaceLevel'

export function LevelOptions() {
  return <>
    <option value="1">1 · Outline</option>
    <option value="2">2 · Summary</option>
    <option value="3">3 · Preview</option>
    <option value="4">4 · Source</option>
  </>
}

export function WorkspaceLevelControl({ workspace, name }: { workspace: WorkspaceLevel; name: string }) {
  const { level, status, reload, save } = workspace
  const failed = status === 'loadFailed' || status === 'saveFailed'
  return <>
    <label>Workspace level
      <select value={level ?? ''} disabled={status !== 'ready'} aria-describedby="workspace-level-hint"
        onChange={event => save(event.target.value ? Number(event.target.value) as Level : null)}>
        <option value="">Inherit global</option>
        <LevelOptions />
      </select>
    </label>
    <p id="workspace-level-hint" role={failed ? 'alert' : 'status'}>
      {failed ? <>
        {status === 'saveFailed' ? 'Couldn’t save workspace level.' : 'Couldn’t load workspace level.'}
        <button className="action" onClick={reload}>Reload level</button>
      </> : status === 'loading' ? 'Loading workspace level…' : status === 'saving' ? 'Saving workspace level…'
        : <>Next open in <bdi>{name}</bdi>.</>}
    </p>
  </>
}
