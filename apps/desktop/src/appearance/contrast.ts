import { codeKeys } from './tokenStyles'
import { contextKeys, labels, type Colors, type Field } from './palette'

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const value = parseInt(hex.slice(i, i + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function warnings(colors: Colors) {
  const issues: string[] = []
  function check(a: Field, b: Field, minimum = 4.5) {
    const x = luminance(colors[a]) + 0.05
    const y = luminance(colors[b]) + 0.05
    const ratio = Math.max(x, y) / Math.min(x, y)
    if (ratio < minimum) issues.push(labels[a] + ' on ' + labels[b].toLowerCase() + ' (' + ratio.toFixed(1) + ':1)')
  }
  for (const key of ['ink', 'dim', 'accent', ...contextKeys] as const) {
    check(key, 'bg')
    check(key, 'panel')
  }
  for (const key of codeKeys) check(key, 'bg')
  check('ink', 'selection')
  check('ink', 'diagramBg')
  check('dim', 'diagramBg')
  check('nodeLabel', 'nodeBg')
  check('connector', 'diagramBg', 3)
  check('activePath', 'diagramBg', 3)
  return issues
}
