import { code } from './plain'
import type { Comparison, Picture, Row, Tracks } from './picture'

/** The words around a picture: one plain sentence first, then a heading for each step. */

const people = /^(?:user|person|member|customer|client|author|player|student|teacher|employee|friend|contact|recipient|subscriber|guest|patient|owner|admin|attendee|candidate)$/i
export const cast = ['Maya', 'Leo', 'Sam', 'Ana', 'Noah', 'Ivy']
export type Thing = 'person' | 'mail' | 'page' | 'box' | 'ticket' | 'date' | 'card'

/** `expiresAt` reads as "expires at". */
export function spoken(name: string) {
  return name.replace(/^[_$]+/, '').replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/_+/g, ' ').toLowerCase()
}

export const isPerson = (name: string) => people.test(spoken(name).split(' ').at(-1)!)

/** What to draw for one turn. Only clear names get their own drawing. */
export function thingFor({ loop, rows }: Tracks): Thing {
  const name = spoken(loop?.item ?? '').split(' ').at(-1)!
  const does = rows[0].does
  if (/`[\w$.>-]*(?:mail|sms|notif|message|remind)[\w$.>-]*`/i.test(does) || /^(?:e?mail|message|notification|invite|reminder)$/.test(name)) return 'mail'
  if (people.test(name)) return 'person'
  if (/^(?:file|path|doc|document|page|note|post|article|line|row|entry|source|module)$/.test(name)) return 'page'
  if (/^(?:order|product|item|package|parcel|asset|bundle)$/.test(name) && loop?.named) return 'box'
  if (/^(?:key|token|ticket|session|id|coupon|code)$/.test(name)) return 'ticket'
  return /^(?:date|day|event|booking|appointment)$/.test(name) ? 'date' : 'card'
}

export function question({ left, operator, right, time }: Comparison) {
  const words = time ? { '>': 'later than', '<': 'earlier than', '>=': 'at or after', '<=': 'at or before' }
    : { '>': 'more than', '<': 'less than', '>=': 'at least', '<=': 'at most' }
  return [code(left), words[operator as '>'], code(right)]
}

const done: Array<[RegExp, string]> = [[/^(?:send|notify|post|publish|emit)/, 'Sent'], [/^(?:save|store|write|persist)/, 'Saved'],
  [/^(?:delete|remove|drop)/, 'Removed'], [/^(?:add|push|append|insert)/, 'Added']]

/** One or two words for how a turn ended. */
export function status({ ends, halts, does }: Row) {
  if (ends === 'failed') return 'Failed'
  if (ends === 'left') return halts ? 'Ends the loop' : 'Skipped'
  const calls = [...does.matchAll(/runs `(?:[\w$]+(?:\.|->|::))*([\w$]+)`/g)].map(match => match[1])
  for (const call of calls) for (const [pattern, word] of done) if (pattern.test(call)) return word
  return /adds to `/.test(does) ? 'Added' : 'Done'
}

/** What the whole thing does, in a sentence or two. */
export function lead(picture: Picture): string {
  if (picture.kind === 'scene') {
    const { lookup, compare, cases } = picture
    const asks = compare && question(compare)
    const whether = asks && 'whether ' + asks[0] + ' is ' + asks[1] + ' ' + asks[2]
    if (!lookup) return 'Checks ' + whether + '.'
    const finds = 'Uses ' + (lookup.literal ? '“' + lookup.key + '”' : code(lookup.key)) + ' to find ' + code(lookup.result)
    const sure = cases.length > 0 && (cases.every(item => item.at === 'lookup') ? 'makes sure it’s there' : 'makes sure it’s complete')
    return [finds, sure, whether && 'checks ' + whether].filter(Boolean).join(', ').replace(/, (?=[^,]*$)/, ', then ') + '.'
  }
  const { rows, loop } = picture
  if (loop) {
    const keeps = rows.some(row => row.ends === 'failed' && !row.halts)
    const halts = rows.find(row => row.halts)
    return 'Goes through ' + (loop.list ? code(loop.list) : 'a list') + ', one ' + (loop.named ? code(loop.item) : 'item') + ' at a time.' +
      (keeps ? ' If one fails, the rest still get their turn.' : '') + (halts ? halts.ends === 'failed' ? ' An error stops the whole list.' : ' It can finish early.' : '')
  }
  const checks = rows.length - 1
  const then = rows.at(-1)!.does
  const handed = /^answers `((?:[\w$.:]|->)+)\(.*`$/.exec(then)
  if (checks > 1) return 'Makes ' + checks + ' checks in order. The first one that applies decides what happens.'
  return 'Makes one check. If it doesn’t apply, ' + (handed ? code(handed[1]) + ' gives the answer.' : 'it ' + then + '.')
}
