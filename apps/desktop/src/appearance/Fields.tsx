import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { TokenButtons } from './TokenButtons'
import { defaultStyle, isCodeKey, type CodeKey, type Styles, type TokenStyle } from './tokenStyles'
import { groups, hex, labels, palettes, parents, type Colors, type Field, type Theme } from './palette'

type Props = {
  children?: ReactNode
  inert: boolean
  theme: Theme
  colors: Colors
  styles: Styles
  changeStyle: (key: CodeKey, value: TokenStyle) => void
  values: Partial<Colors>
  query: string
  finish: () => void
  change: (key: Field, value?: string) => void
}

export function Fields({ children, inert, theme, colors, styles, changeStyle, values, query, finish, change }: Props) {
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = list.current!
    const observer = new ResizeObserver(() => {
      const active = document.activeElement
      if (!active || !node.contains(active)) return
      const bounds = node.getBoundingClientRect()
      const field = active.getBoundingClientRect()
      if (field.top < bounds.top + 3 || field.bottom > bounds.bottom - 3) {
        active.scrollIntoView({ block: 'nearest' })
      }
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [query, theme])

  const words = query.trim().toLowerCase().replaceAll('-', '').split(/\s+/)
  const sections = groups.map(([group, keys]) => {
    const matches = keys.filter(key => {
      const terms = [group, labels[key], key, group === 'Code' ? 'font style bold italic' : ''].join(' ').toLowerCase()
      return words.every(word => terms.includes(word))
    })
    if (!matches.length) return null
    return <section key={group} aria-label={group}>
      <h3>{group}</h3>
      {matches.map(key => {
        const value = values[key] ?? colors[key]
        const custom = values[key] !== undefined || (isCodeKey(key) && styles[key] !== undefined)
        const label = labels[key]
        const parent = parents[key]
        const origin = values[key] !== undefined ? 'Custom color' : parent ? 'Follows ' + labels[parent] : 'Built-in color'
        const fallback = parent ? colors[parent] : palettes[theme][key]
        return <div className="color-field" key={key}>
          <input type="color" value={colors[key]} aria-label={'Pick ' + label}
            onPointerDown={finish} onBlur={finish} onChange={event => change(key, event.target.value)} />
          <label htmlFor={'hex-' + key}>{label}</label>
          {isCodeKey(key) && <TokenButtons label={label} style={styles[key] ?? defaultStyle(key, styles)}
            change={value => changeStyle(key, value)} />}
          <input type="text" id={'hex-' + key} value={value} spellCheck={false}
            aria-invalid={!hex(value)} aria-describedby={!hex(value) ? 'hex-error' : undefined}
            title={origin} aria-description={origin}
            onBlur={finish} onChange={event => change(key, event.target.value)} />
          {custom ? <button aria-label={'Reset ' + label}
            title={'Reset to ' + fallback + (isCodeKey(key) ? ' and default font style' : '')}
            onClick={() => {
              change(key)
              document.getElementById('hex-' + key)?.focus()
            }}>Reset</button>
            : <span className="color-origin" title={origin} aria-hidden="true">{parent ? origin : 'Default'}</span>}
        </div>
      })}
    </section>
  })
  return <div ref={list} inert={inert} className="palette-fields" key={query + theme}>
    {!query.trim() && children}
    {sections.some(Boolean) ? sections : <p role="status">No matching colors or styles.</p>}
  </div>
}
