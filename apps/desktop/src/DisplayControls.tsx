import { cursorLabel, cursorStyles, readingWidths, widthLabel } from './readerSettings'
import type { ReadingMatch } from './readingSearch'
import type { TabWidths } from './tabWidths'
import { TabWidthControls } from './TabWidthControls'
import type { ReaderDisplay } from './editor/readerDisplay'

type Props = { matches: ReadingMatch; tabs?: (keyof TabWidths)[]; display: ReaderDisplay; change: (display: ReaderDisplay) => void }

export function DisplayControls({ matches, tabs, display, change }: Props) {
  const { readingWidth, ...rest } = display
  function setCursor(value: string) {
    const { cursorStyle, ...other } = display
    change(value === 'wide' || value === 'underline' ? { ...other, cursorStyle: value } : other)
  }

  function setWidth(value: string) {
    const width = readingWidths.find(size => String(size) === value)
    change(width ? { ...rest, readingWidth: width } : rest)
  }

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
    {matches('Reading width') && <label>Reading width
      <select value={readingWidth ?? ''} onChange={event => setWidth(event.target.value)}>
        <option value="">{widthLabel()}</option>
        {readingWidths.map(width => <option key={width} value={width}>{widthLabel(width)}</option>)}
      </select>
    </label>}
    {matches('Cursor appearance') && <label>Cursor appearance
      <select value={display.cursorStyle ?? ''} onChange={event => setCursor(event.target.value)}>
        <option value="">{cursorLabel()}</option>
        {Object.entries(cursorStyles).map(([style, label]) => <option key={style} value={style}>{label}</option>)}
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
