import type { BlockContext } from '../editor/blockContext'

export type ExplanationTarget = Readonly<{
  requestId: string
  revision: number
  from: number
  to: number
}>

export type Explanation = {
  summary: NonNullable<BlockContext['summary']>
  insights: NonNullable<BlockContext['insights']>
}

export type ExplanationResponse = ExplanationTarget & {
  behavior: Claim
  strengths: Claim[]
  tradeoffs: Claim[]
}

type Claim = { text: string; from: number; to: number }

const meaningfulCode = /[^\s{}()\[\],;\p{Cc}\p{Cf}\p{Default_Ignorable_Code_Point}]/u
const proseContent = /(?!\p{Default_Ignorable_Code_Point})[\p{L}\p{N}]/u

type Offsets = Map<Explanation['summary'], { from: number; to: number; anchor: number }>
const citations = new WeakMap<Explanation, Offsets>()

export function citationSpan(explanation: Explanation, row: Explanation['summary']) {
  return citations.get(explanation)?.get(row)
}

const responseKeys = ['requestId', 'revision', 'from', 'to', 'behavior', 'strengths', 'tradeoffs']
const claimKeys = ['text', 'from', 'to']

function propertyCount(json: string) {
  let count = 0
  let quoted = false
  for (let i = 0; i < json.length; i++) {
    if (quoted && json[i] === '\\') i++
    else if (json[i] === '"') quoted = !quoted
    else if (!quoted && json[i] === ':') count++
  }
  return count
}

function fields(value: unknown, keys: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

export function validateExplanation(
  json: unknown, target: ExplanationTarget, source: string, firstLine: number,
): Explanation | undefined {
  const result = readExplanation(json, target, source, firstLine)
  return result === 'stale' ? undefined : result
}

export function readExplanation(
  json: unknown, target: ExplanationTarget, source: string, firstLine: number,
): Explanation | 'stale' | undefined {
  if (typeof json !== 'string' || json.length > 8192 || !target.requestId ||
      !Number.isSafeInteger(target.revision) || target.revision < 0 ||
      !Number.isSafeInteger(target.from) || target.from < 0 || !Number.isSafeInteger(target.to) ||
      !Number.isSafeInteger(firstLine) || firstLine < 1 || source.length !== target.to - target.from) return
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch {
    return
  }
  if (!fields(value, responseKeys) ||
      typeof value.requestId !== 'string' || !value.requestId.trim() ||
      typeof value.revision !== 'number' || !Number.isSafeInteger(value.revision) || value.revision < 0 ||
      typeof value.from !== 'number' || !Number.isSafeInteger(value.from) || value.from < 0 ||
      typeof value.to !== 'number' || !Number.isSafeInteger(value.to) || value.to <= value.from) return
  const { behavior, strengths, tradeoffs } = value
  if (!Array.isArray(strengths) || strengths.length > 3 || !Array.isArray(tradeoffs) || tradeoffs.length > 3) return
  const claims = [behavior, ...strengths, ...tradeoffs]
  if (!claims.every(item => fields(item, claimKeys)) ||
      propertyCount(json) !== responseKeys.length + claims.length * claimKeys.length) return
  if (value.requestId !== target.requestId || value.revision !== target.revision ||
      value.from !== target.from || value.to !== target.to) return 'stale'

  const offsets: Offsets = new Map()
  const seen = new Set<string>()
  function claim(item: Record<string, unknown>) {
    const { text, from, to } = item
    if (typeof text !== 'string' || text.length > 240 || !proseContent.test(text) ||
        /[\p{Cc}\p{Cs}\p{Bidi_Control}\u2028\u2029]/u.test(text) ||
        typeof from !== 'number' || typeof to !== 'number' ||
        !Number.isSafeInteger(from) || !Number.isSafeInteger(to) ||
        from < target.from || to > target.to || from >= to) return
    const start = from - target.from
    const excerpt = source.slice(start, to - target.from)
    const firstMeaningful = excerpt.search(meaningfulCode)
    if (firstMeaningful < 0 || /[\uD800-\uDFFF]/u.test(excerpt)) return
    const prose = text.trim()
    const key = prose.replace(/\s+/gu, ' ').replace(/ ?\.$/u, '')
    if (seen.has(key)) return
    seen.add(key)
    const offset = start + firstMeaningful
    let line = firstLine
    for (let i = 0; i < offset; i++) if (source[i] === '\n') line++
    const row = { text: prose, line }
    offsets.set(row, { from: start, to: to - target.from, anchor: offset })
    return row
  }

  const summary = claim(claims[0])
  if (!summary) return
  const insights: Explanation['insights'] = []
  for (const [kind, items] of [['strength', strengths], ['tradeoff', tradeoffs]] as const) {
    for (const item of items) {
      const row = claim(item)
      if (!row) return
      insights.push(Object.assign(row, { kind }))
    }
  }
  const explanation = { summary, insights }
  citations.set(explanation, offsets)
  return explanation
}
