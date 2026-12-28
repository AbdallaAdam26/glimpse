import type { ReadingMatch } from './readingSearch'
import { sizes, type Settings } from './readerSettings'
import { fonts, spacing } from './typography'

type Props = { matches: ReadingMatch; settings: Settings; save: (settings: Settings) => void }

export function TypographyControls({ matches, settings, save }: Props) {
  return <div className="typography-controls" role="group" aria-label="Code typography">
    {matches('Font family') && <label>Font family
      <select value={settings.fontFamily}
        onChange={event => save({ ...settings, fontFamily: event.target.value as Settings['fontFamily'] })}>
        {Object.entries(fonts).map(([key, font]) => <option key={key} value={key}>{font.label}</option>)}
      </select>
    </label>}
    {matches('Text size') && <label>Text size
      <select value={settings.fontSize} onChange={event => save({ ...settings, fontSize: Number(event.target.value) })}>
        {sizes.map(size => <option key={size} value={size}>{size} px</option>)}
      </select>
    </label>}
    {matches('Line spacing') && <label>Line spacing
      <select value={settings.lineSpacing}
        onChange={event => save({ ...settings, lineSpacing: event.target.value as Settings['lineSpacing'] })}>
        {Object.entries(spacing).map(([key, option]) => <option key={key} value={key}>{option.label}</option>)}
      </select>
    </label>}
    {matches('Ligatures') && <label title="Use ligatures when the selected font supports them">
      <input type="checkbox" checked={settings.ligatures}
        onChange={event => save({ ...settings, ligatures: event.target.checked })} />
      Ligatures
    </label>}
  </div>
}
