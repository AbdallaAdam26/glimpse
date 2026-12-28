import { groups, hex, labels, palettes, type Colors, type Field, type Theme } from './palette'

type Props = {
  inert: boolean
  theme: Theme
  colors: Colors
  values: Partial<Colors>
  query: string
  finish: () => void
  change: (key: Field, value?: string) => void
}

export function Fields({ inert, theme, colors, values, query, finish, change }: Props) {
  const search = query.trim().toLowerCase().replaceAll('-', '')
  const sections = groups.map(([group, keys]) => {
    const matches = keys.filter(key =>
      [group, labels[key], key].join(' ').toLowerCase().includes(search))
    if (!matches.length) return null
    return <section key={group} aria-label={group}>
      <h3>{group}</h3>
      {matches.map(key => {
        const value = values[key] ?? colors[key]
        const custom = values[key] !== undefined
        const label = labels[key]
        return <div className="color-field" key={key}>
          <input type="color" value={colors[key]} aria-label={'Pick ' + label}
            onPointerDown={finish} onBlur={finish} onChange={event => change(key, event.target.value)} />
          <label htmlFor={'hex-' + key}>{label}</label>
          <input type="text" id={'hex-' + key} value={value} spellCheck={false}
            aria-invalid={!hex(value)} aria-describedby={!hex(value) ? 'hex-error' : undefined}
            title={custom ? 'Custom color' : 'Built-in color'}
            onBlur={finish} onChange={event => change(key, event.target.value)} />
          {custom ? <button aria-label={'Reset ' + label}
            title={'Reset to ' + palettes[theme][key]} onClick={() => change(key)}>Reset</button>
            : <span>Default</span>}
        </div>
      })}
    </section>
  })
  return <div inert={inert} className="palette-fields" key={query + theme}>
    {sections.some(Boolean) ? sections : <p role="status">No matching colors.</p>}
  </div>
}
