import { revealFirst } from './revealFirst'
import type { ReaderDisplay } from './editor/readerDisplay'
import { labels, languages, widths, type TabWidths } from './tabWidths'

type Props = { tabs?: (keyof TabWidths)[]; display: ReaderDisplay; change: (display: ReaderDisplay) => void }

export function TabWidthControls({ tabs, display, change }: Props) {
  const { tabWidths = {}, ...rest } = display
  const base = tabWidths.default ?? 4
  const count = languages.filter(key => key !== 'default' && tabWidths[key] !== undefined).length

  function set(key: keyof TabWidths, value: string) {
    const next = { ...tabWidths }
    const width = widths.find(size => String(size) === value)
    if (width) next[key] = width
    else delete next[key]
    change(Object.keys(next).length ? { ...rest, tabWidths: next } : rest)
  }

  if (tabs?.length === 0) return null
  const controls = <>
    <p>Display only. Existing tabs stay in the file.</p>
    {(tabs ?? languages).map(key => <label key={key}>{labels[key]}
      <select aria-label={labels[key] + ' tab width'} value={tabWidths[key] ?? (key === 'default' ? base : '')}
        onChange={event => set(key, event.target.value)}>
        {key !== 'default' && <option value="">Inherit ({base})</option>}
        {widths.map(width => <option key={width} value={width}>{width} columns</option>)}
      </select>
    </label>)}
  </>
  if (tabs) return <div className="tab-widths">
    <strong>Tab widths</strong>
    {controls}
  </div>

  return <details className="tab-widths">
    <summary onClick={revealFirst}>Tab widths<span>{base} columns{count > 0 && ' · ' + count + (count === 1 ? ' override' : ' overrides')}</span></summary>
    {controls}
    <button className="action" disabled={!Object.keys(tabWidths).length} onClick={() => change(rest)}>Reset tab widths</button>
  </details>
}
