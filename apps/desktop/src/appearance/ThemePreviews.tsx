import { palettes, type Colors, type Theme } from './palette'
import { startingPoints } from './startingPoints'
import './themePreviews.css'

type Props = {
  theme: Theme
  selected?: string
  choose: (colors: Partial<Colors>) => void
}

export function ThemePreviews({ theme, selected, choose }: Props) {
  return <div className="theme-previews" role="group" aria-label="Theme previews">
    {startingPoints[theme].map(({ name, colors }) => {
      const palette = { ...palettes[theme], ...colors }
      return <button key={name} aria-pressed={name === selected} onClick={() => {
        if (name !== selected) choose(colors)
      }}>
        <code aria-hidden="true" style={{ backgroundColor: palette.bg, color: palette.ink }}>
          <span style={{ color: palette.keyword }}>const </span>
          <span style={{ color: palette.variable }}>n</span>
          {' = '}<span style={{ color: palette.number }}>1</span><br />
          <span style={{ color: palette.function }}>print</span>(<span style={{ color: palette.string }}>"Hi"</span>)
        </code>
        {name}
      </button>
    })}
  </div>
}
