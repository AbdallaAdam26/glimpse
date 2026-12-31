import { pathFilterError } from '../editor/searchPath'
import type { SymbolFilter } from '../editor/symbolFilter'
import type { MatchFilters } from './search'

const kinds = { all: 'All', callable: 'Callable', type: 'Type', other: 'Other' } satisfies Record<SymbolFilter, string>

type Props = {
  kind?: SymbolFilter
  changeKind: (kind: SymbolFilter) => void
  options: MatchFilters
  toggle: (key: keyof MatchFilters) => void
  path: string
  editPath: (path: string) => void
  rejectPath: (message: string) => void
  disabled: boolean
  search: () => void
}

export function MatchOptions({ kind, changeKind, options, toggle, path, editPath, rejectPath, disabled, search }: Props) {
  const invalid = !!pathFilterError(path)
  return <div className="match-options" role="group" aria-label="Match options" onKeyDown={event => {
    if (event.target instanceof HTMLSelectElement || event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (!disabled && !invalid && !event.repeat) search()
  }}>
    {kind && <label>Kind
      <select value={kind} disabled={disabled} onChange={event => changeKind(event.target.value as SymbolFilter)}>
        {Object.entries(kinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>}
    <label><input type="checkbox" checked={!!options.ignoreCase} disabled={disabled}
      onChange={() => toggle('ignoreCase')} />Ignore case</label>
    {kind ? <label id="exact-name-label"><input type="checkbox" checked={!!options.exactName} disabled={disabled}
      onChange={() => toggle('exactName')} />Exact name</label>
      : <label id="whole-word-label"><input type="checkbox" checked={!!options.wholeWord} disabled={disabled}
        onChange={() => toggle('wholeWord')} />Whole word</label>}
    <div className="search-path">
      <label htmlFor="path-filter">Path contains</label>
      <input id="path-filter" value={path} readOnly={disabled} title="Paths are case-sensitive" placeholder="src/ or .rs" autoComplete="off"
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
      <span id="path-hint" hidden>Paths are case-sensitive</span>
    </div>
  </div>
}
