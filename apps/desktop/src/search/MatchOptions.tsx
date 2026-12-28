import { pathFilterError } from '../editor/searchPath'
import type { SearchOptions } from './search'

type Props = {
  options: SearchOptions
  toggle: (key: keyof SearchOptions) => void
  path: string
  editPath: (path: string) => void
  rejectPath: (message: string) => void
  disabled: boolean
  search: () => void
}

export function MatchOptions({ options, toggle, path, editPath, rejectPath, disabled, search }: Props) {
  const invalid = !!pathFilterError(path)
  return <div className="match-options" role="group" aria-label="Match options" onKeyDown={event => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (!disabled && !invalid && !event.repeat) search()
  }}>
    <label><input type="checkbox" checked={!!options.ignoreCase} disabled={disabled}
      onChange={() => toggle('ignoreCase')} />Ignore case</label>
    <label id="whole-word-label"><input type="checkbox" checked={!!options.wholeWord} disabled={disabled}
      onChange={() => toggle('wholeWord')} />Whole word</label>
    <div className="search-path">
      <label htmlFor="path-filter">Path contains</label>
      <input id="path-filter" value={path} readOnly={disabled} placeholder="src/ or .rs" autoComplete="off"
        spellCheck={false} autoCapitalize="none" aria-invalid={invalid}
        aria-describedby={invalid ? 'path-hint search-error' : 'path-hint'}
        onChange={event => editPath(event.target.value)}
        onPaste={event => {
          const problem = pathFilterError(event.clipboardData.getData('text/plain'))
          if (problem) {
            event.preventDefault()
            rejectPath(problem)
          }
        }} />
      <span id="path-hint">Case-sensitive</span>
    </div>
  </div>
}
