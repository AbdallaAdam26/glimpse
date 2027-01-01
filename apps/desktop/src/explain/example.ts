import type { Comparison, Scene } from './picture'

/** Example values for the pictures. They only depend on names, so a picture never changes by itself. */
export function exampleKeys({ key, literal }: NonNullable<Scene['lookup']>) {
  const letter = (/[a-z]/i.exec(key.split('.').at(-1)!)?.[0] ?? 'k').toLowerCase()
  const keys = ['118', '377', '512'].map(number => letter + '-' + number)
  return { others: keys, found: literal ? key : letter + '-204' }
}

export type Scale = { min: number; max: number; step: number; still: number; start: number }

function test(left: number, operator: string, right: number) {
  return operator === '>' ? left > right : operator === '<' ? left < right : operator === '>=' ? left >= right : left <= right
}

export function holds({ operator, moves }: Comparison, moving: number, still: number) {
  return moves === 'left' ? test(moving, operator, still) : test(still, operator, moving)
}

/** Where the line starts and ends, and where both values sit on it. */
export function scaleFor(compare: Comparison): Scale {
  const { time, fixed, left, right, moves } = compare
  const scale = time ? { min: 12, max: 20, step: .25, still: 17.5 }
    : fixed === undefined ? { min: 0, max: 100, step: 1, still: 62 }
      : !Number.isInteger(fixed) ? { min: 0, max: fixed * 2, step: fixed / 20, still: fixed }
        : fixed > 0 ? { min: 0, max: fixed * 2, step: Math.max(1, Math.round(fixed / 50)), still: fixed }
          : { min: /\.(?:length|size)$|count/i.test(moves === 'left' ? left : right) ? 0 : -10, max: 10, step: 1, still: 0 }
  const far = scale.max - scale.min
  const places = [scale.min + far * .3, scale.min + far * .8].map(value => Math.round(value / scale.step) * scale.step)
  return { ...scale, start: places.find(value => holds(compare, value, scale.still)) ?? places[0] }
}

export function shown(value: number, time: boolean) {
  if (!time) return String(Math.round(value * 100) / 100)
  const minutes = Math.round(value * 60)
  return Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0')
}

/** How far apart the two values are, in words. */
export function gap(compare: Comparison, moving: number, still: number) {
  const { left, right, moves, time } = compare
  const difference = moves === 'left' ? moving - still : still - moving
  const names = ['`' + left + '`', '`' + right + '`']
  if (Math.abs(difference) < 1e-9) return names.join(' and ') + ' are the same'
  const minutes = Math.round(Math.abs(difference) * 60)
  const amount = time
    ? [Math.floor(minutes / 60) && Math.floor(minutes / 60) + ' h', minutes % 60 && minutes % 60 + ' min'].filter(Boolean).join(' ') + ' '
    : ''
  return names[0] + ' is ' + amount + (time ? difference > 0 ? 'after ' : 'before ' : difference > 0 ? 'more than ' : 'less than ') + names[1]
}
