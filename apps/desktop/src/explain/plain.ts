/** Turns common conditions and results into everyday words. Anything unfamiliar stays as code. */

export function code(text: string) {
  return '`' + text.replaceAll('`', "'") + '`'
}

export function split(text: string, pattern: RegExp) {
  const parts: string[] = []
  let depth = 0
  // Rust lists types as `read::<u8, u16>()`, where the comma separates nothing else.
  let types = 0
  let quote = ''
  let start = 0
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (quote) {
      if (char === '\\') index++
      else if (char === quote) quote = ''
    } else if (char === '"' || char === "'" || char === '`') quote = char
    else if ('([{'.includes(char)) depth++
    else if (')]}'.includes(char)) depth--
    else if (char === '<' && (types || text.slice(index - 2, index) === '::')) types++
    else if (char === '>' && types && text[index - 1] !== '-') types--
    else if (!depth && !types) {
      pattern.lastIndex = index
      const found = pattern.exec(text)
      if (!found) continue
      parts.push(text.slice(start, index))
      start = index + found[0].length
      index = start - 1
    }
  }
  return [...parts, text.slice(start)].map(part => part.trim())
}

/** Stands in for `->` while a condition is read, so its `>` isn't taken for a comparison. */
const arrow = '\uE000'
const path = /^[\w$]+(?:(?:\??\.|\??\uE000)[\w$]+)*$/
const missing = /^(?:undefined|null|None|nil|NULL|nullptr)$/
const comparisons: Record<string, [string, string]> = {
  '>': ['is more than ', ''], '<': ['is less than ', ''], '>=': ['is at least ', ''], '<=': ['is at most ', ''],
  '===': ['is ', 'is missing'], '==': ['is ', 'is missing'], is: ['is ', 'is missing'],
  '!==': ['isn’t ', 'isn’t missing'], '!=': ['isn’t ', 'isn’t missing'], 'is not': ['isn’t ', 'isn’t missing'],
}

/** What a bare value means as a condition: only yes or no, or also "not zero" as in C. */
export type Truth = boolean | 'zero'

function single(text: string, strict: Truth): string | undefined {
  const kind = /^typeof\s+([\w$.]+)\s*([!=])==?\s*["'](\w+)["']$/.exec(text)
  if (kind) {
    const article = /^[aeiou]/.test(kind[3]) ? 'an ' : 'a '
    return code(kind[1]) + (kind[2] === '!' ? ' isn’t ' : ' is ') + (kind[3] === 'undefined' ? 'undefined' : article + kind[3])
  }
  const has = /^(!\()?["']([^"']+)["']\s+in\s+([\w$.]+)(\))?$/.exec(text)
  if (has && !!has[1] === !!has[4]) return code(has[3]) + (has[1] ? ' has no ' : ' has ') + code(has[2])
  const empty = /^(!|not\s+)?([\w$.]+)\.is_(none|some|empty)\(\)$/.exec(text)
  if (empty) {
    const no = !!empty[1] !== (empty[3] === 'some')
    return code(empty[2]) + (no ? ' isn’t ' : ' is ') + (empty[3] === 'empty' ? 'empty' : 'missing')
  }
  const trouble = /^\w*[eE]rr\s*(!=|==)\s*nil$/.exec(text)
  if (trouble) return trouble[1] === '!=' ? 'something went wrong' : 'nothing went wrong'
  const given = /^(!\s*)?(isset|empty)\((\$[^()]+)\)$/.exec(text)
  if (given) return code(given[3]) + (given[1] ? ' isn’t ' : ' is ') + (given[2] === 'isset' ? 'set' : 'empty')
  const bare = /^(!\s*)?([\w$.\uE000]+)(?:\.|\uE000)(?:isEmpty|empty)\(\)$/.exec(text)
  if (bare) return code(bare[2]) + (bare[1] ? ' isn’t empty' : ' is empty')
  const same = /^(!\s*)?([\w$.]+)\.equals\(([^()]+)\)$/.exec(text)
  if (same) return code(same[2]) + (same[1] ? ' isn’t ' : ' is ') + code(same[3])
  const compared = /^([^<>=!]+?)\s*(===|!==|==|!=|>=|<=|>|<|\bis not\b|\bis\b)\s*([^<>=!]+)$/.exec(text)
  if (compared) {
    const [, left, operator, right] = compared
    const length = /^([\w$.\uE000]+)\.(?:length|(?:length|size)\(\))$/.exec(left) ?? /^(?:len|count|strlen)\(([\w$.\uE000]+)\)$/.exec(left)
    if (length && right === '0') {
      if (/^={2,3}$/.test(operator)) return code(length[1]) + ' is empty'
      if (/^(?:!==?|>)$/.test(operator) && !/\.length$/.test(left)) return code(length[1]) + ' isn’t empty'
    }
    if (/^(?:""|'')$/.test(right) && /^[!=]==?$/.test(operator)) return code(left.trim()) + (operator[0] === '!' ? ' isn’t empty' : ' is empty')
    const [words, gone] = comparisons[operator]
    return code(left.trim()) + ' ' + (gone && missing.test(right) ? gone : words + code(right.trim()))
  }
  const negated = /^(?:!|not\s+)(.+)$/.exec(text)
  const value = (negated?.[1] ?? text).trim()
  const call = /^[\w$.:\uE000]+ ?\([^()]*\)$/.test(value)
  if (!path.test(value) && !call) return
  if (strict === true || call || /^(?:\w+\.)*(?:is|has|can|should)(?:[A-Z_]|$)/.test(value)) return code(value) + (negated ? ' isn’t true' : ' is true')
  const sized = /^(.+?)\??\.(?:length|size)$/.exec(value)
  if (sized) return code(sized[1]) + (negated ? ' is empty' : ' isn’t empty')
  if (strict) return code(value) + (negated ? ' is false, zero or missing' : ' isn’t false, zero or missing')
  return code(value) + (negated ? ' is empty or false' : ' has a value')
}

/** `strict` languages only allow real yes/no values in a condition. */
export function condition(text: string, strict: Truth = false): string | undefined {
  if (text.includes('->')) return condition(text.replaceAll('->', arrow), strict)?.replaceAll(arrow, '->')
  for (const [pattern, word] of [[/\|\||\bor\b/y, ', or '], [/&&|\band\b/y, ', and ']] as const) {
    const parts = split(text, pattern)
    if (parts.length === 1) continue
    if (parts.length > 3) return
    const said = parts.map(part => condition(part, strict))
    return said.every(Boolean) ? said.join(word) : undefined
  }
  return single(text.trim(), strict)
}

const outcomes: Record<string, [string, string]> = {
  err: [' fails', ' works'], ok: [' works', ' fails'], none: [' is missing', ' isn’t missing'],
  some: [' isn’t missing', ' is missing'], empty: [' is empty', ' isn’t empty'],
}

/** What a test insists on. */
export function assertion(macro: string, source: string) {
  const [left = '', right = ''] = split(source, /,/y)
  const value = (text: string) => code(text.replace(/(?:\.unwrap\(\))+$/, ''))
  if (macro !== 'assert') return value(left) + (macro === 'assert_eq' ? ' equals ' : ' is different from ') + value(right)
  const outcome = /^(!?)(.+)\.is_(err|ok|none|some|empty)\(\)$/.exec(left)
  if (outcome && split(left, /&&|\|\|/y).length === 1) return code(outcome[2]) + outcomes[outcome[3]][outcome[1] ? 1 : 0]
  return condition(left, true) ?? code(left) + ' holds'
}

export function answer(value: string) {
  if (/^(?:true|True|TRUE)$/.test(value)) return 'yes'
  if (/^(?:false|False|FALSE)$/.test(value)) return 'no'
  if (!value || missing.test(value)) return 'nothing'
  const compared = /\s(?:[<>]=?|[!=]==?)\s/.test(value) && !/\|\||&&|\?|=>|\bor\b|\band\b|\bif\b/.test(value)
  const said = compared && condition(value)
  return said ? 'yes if ' + said + ', and no otherwise' : code(value)
}
