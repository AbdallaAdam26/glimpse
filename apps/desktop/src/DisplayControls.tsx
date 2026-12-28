import type { ReadingMatch } from './readingSearch'
import type { TabWidths } from './tabWidths'
import { TabWidthControls } from './TabWidthControls'
import type { ReaderDisplay } from './editor/readerDisplay'

type Props = { matches: ReadingMatch; tabs?: (keyof TabWidths)[]; display: ReaderDisplay; change: (display: ReaderDisplay) => void }

export function DisplayControls({ matches, tabs, display, change }: Props) {
  return <div className="display-controls" role="group" aria-label="Editor display">
    {matches('Line numbers') && <label>Line numbers
      <select value={display.lineNumbers}
        onChange={event => change({ ...display, lineNumbers: event.target.value as ReaderDisplay['lineNumbers'] })}>
        <option value="absolute">Absolute</option>
        <option value="relative">Relative</option>
        <option value="off">Off</option>
      </select>
    </label>}
    {matches('Whitespace') && <label>Whitespace
      <select value={display.whitespace}
        onChange={event => change({ ...display, whitespace: event.target.value as ReaderDisplay['whitespace'] })}>
        <option value="off">Off</option>
        <option value="trailing">Trailing only</option>
        <option value="all">All</option>
      </select>
    </label>}
    {matches('Wrap long lines') && <label>Wrap long lines
      <input type="checkbox" checked={display.wrap}
        onChange={event => change({ ...display, wrap: event.target.checked })} />
    </label>}
    {matches('Highlight active line') && <label>Highlight active line
      <input type="checkbox" checked={display.activeLine}
        onChange={event => change({ ...display, activeLine: event.target.checked })} />
    </label>}
    <TabWidthControls tabs={tabs} display={display} change={change} />
  </div>
}
