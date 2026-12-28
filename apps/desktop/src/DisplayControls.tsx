import { TabWidthControls } from './TabWidthControls'
import type { ReaderDisplay } from './editor/readerDisplay'

type Props = { display: ReaderDisplay; change: (display: ReaderDisplay) => void }

export function DisplayControls({ display, change }: Props) {
  return <div className="display-controls" role="group" aria-label="Editor display">
    <label>Line numbers
      <select value={display.lineNumbers}
        onChange={event => change({ ...display, lineNumbers: event.target.value as ReaderDisplay['lineNumbers'] })}>
        <option value="absolute">Absolute</option>
        <option value="relative">Relative</option>
        <option value="off">Off</option>
      </select>
    </label>
    <label>Whitespace
      <select value={display.whitespace}
        onChange={event => change({ ...display, whitespace: event.target.value as ReaderDisplay['whitespace'] })}>
        <option value="off">Off</option>
        <option value="trailing">Trailing only</option>
        <option value="all">All</option>
      </select>
    </label>
    <label>Wrap long lines
      <input type="checkbox" checked={display.wrap}
        onChange={event => change({ ...display, wrap: event.target.checked })} />
    </label>
    <label>Highlight active line
      <input type="checkbox" checked={display.activeLine}
        onChange={event => change({ ...display, activeLine: event.target.checked })} />
    </label>
    <TabWidthControls display={display} change={change} />
  </div>
}
