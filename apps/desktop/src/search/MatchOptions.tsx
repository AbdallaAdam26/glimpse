import type { SearchOptions } from './search'

type Props = {
  options: SearchOptions
  toggle: (key: keyof SearchOptions) => void
  disabled: boolean
  search: () => void
}

export function MatchOptions({ options, toggle, disabled, search }: Props) {
  return <div className="match-options" role="group" aria-label="Match options" onKeyDown={event => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (!disabled && !event.repeat) search()
  }}>
    <label><input type="checkbox" checked={!!options.ignoreCase} disabled={disabled}
      onChange={() => toggle('ignoreCase')} />Ignore case</label>
    <label id="whole-word-label"><input type="checkbox" checked={!!options.wholeWord} disabled={disabled}
      onChange={() => toggle('wholeWord')} />Whole word</label>
  </div>
}
