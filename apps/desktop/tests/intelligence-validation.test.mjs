import assert from 'node:assert/strict'
import test from 'node:test'
import { readExplanation, validateExplanation } from '../src/intelligence/explanation.ts'
import selection from '../src-tauri/tests/fixtures/selection.json' with { type: 'json' }

const source = 'function key() {\n  return "🌿"\n}'
const target = { requestId: 'a', revision: 0, from: 15, to: 15 + source.length }
const from = target.from + source.indexOf('return')
const behavior = { from, to: from + 6, text: 'Returns a leaf.' }
const response = { ...target, behavior, strengths: [], tradeoffs: [] }
const validate = value => validateExplanation(JSON.stringify(value), target, source, 4)

const withInsights = {
  ...response,
  strengths: [{ ...behavior, text: 'Uses "text": with a backslash \\ and braces {}.' }],
  tradeoffs: [{ ...behavior, text: 'Fixed value: 🌿' }],
}

test('duplicate envelope and claim fields are invalid even for stale targets', () => {
  const raw = JSON.stringify(withInsights)
  for (const [key, duplicate] of [
    ['"revision":', '"revision":0,"revision":'],
    ['"requestId":', '"request\\u0049d":"old","requestId":'],
    ['"behavior":', '"behavior":null,"behavior":'],
    ['"behavior":{', '"behavior":{"from":0,'],
    ['"strengths":[{', '"strengths":[{"t\\u0065xt":"other",'],
    ['"tradeoffs":[{', '"tradeoffs":[{"to":0,'],
  ]) {
    const input = raw.replace(key, duplicate)
    assert.deepEqual(JSON.parse(input), withInsights)
    assert.equal(readExplanation(input, target, source, 4), undefined)
    assert.equal(readExplanation(input, { ...target, revision: 1 }, source, 4), undefined)
  }
})

test('escaped field names, punctuation in prose and repeated fields in separate claims are valid', () => {
  const raw = JSON.stringify(withInsights, null, 2)
    .replace('"revision"', '"r\\u0065vision"').replaceAll('"text"', '"t\\u0065xt"')
  const result = readExplanation(raw, target, source, 4)
  assert.deepEqual(result?.insights.map(item => item.text), [withInsights.strengths[0].text, withInsights.tradeoffs[0].text])
  assert.equal(readExplanation(raw, { ...target, revision: 1 }, source, 4), 'stale')
})

test('shared native selection maps UTF-16 citations to document lines and rejects stale answers', () => {
  const { source, firstLine, answer } = selection
  const current = { requestId: '7-2-4-9', revision: 12, from: 20, to: 20 + source.length }
  const read = target => validateExplanation(JSON.stringify(answer), target, source, firstLine)
  assert.deepEqual(read(current), {
    summary: { text: answer.behavior.text, line: 6 },
    insights: [
      { kind: 'strength', text: answer.strengths[0].text, line: 5 },
      { kind: 'tradeoff', text: answer.tradeoffs[0].text, line: 6 },
    ],
  })
  assert.equal(read({ ...current, revision: 13 }), undefined)
  assert.equal(read({ ...current, requestId: '7-2-4-10' }), undefined)
  assert.equal(read({ ...current, from: 21, to: current.to + 1 }), undefined)
})

test('uses the trusted normalized UTF-16 range to derive one-based evidence lines', () => {
  assert.deepEqual(validate(response), { summary: { line: 5, text: behavior.text }, insights: [] })
  const claim = { from: target.from, to: target.to, text: 'Single return.' }
  assert.deepEqual(validate({ ...response, strengths: [claim] }).insights,
    [{ kind: 'strength', line: 4, text: claim.text }])
})

test('rejects repetitions of the summary across citations and categories', () => {
  const otherLine = { from: target.from, to: target.from + 8, text: '  Returns   a\u00a0 leaf  ' }
  for (const category of ['strengths', 'tradeoffs']) {
    for (const claim of [behavior, otherLine, { ...otherLine, text: behavior.text }]) {
      assert.equal(validate({ ...response, [category]: [claim] }), undefined)
    }
  }
})

test('rejects repeated insights within and across categories regardless of line', () => {
  const first = { from: target.from, to: target.from + 8, text: 'Uses a literal' }
  const repeat = { ...behavior, text: ' Uses  a literal.  ' }
  for (const claims of [
    { strengths: [first, repeat] },
    { tradeoffs: [first, repeat] },
    { strengths: [first], tradeoffs: [repeat] },
    { strengths: [first], tradeoffs: [{ ...behavior, text: first.text }] },
  ]) assert.equal(validate({ ...response, ...claims }), undefined)
})

test('keeps case-sensitive identifiers and distinct prose at the same citation', () => {
  const strengths = [{ ...behavior, text: 'Uses  key.' }, { ...behavior, text: 'Uses Key.' }]
  const tradeoffs = [{ ...behavior, text: 'Uses key?' }]
  assert.deepEqual(validate({ ...response, strengths, tradeoffs }).insights, [
    { kind: 'strength', line: 5, text: 'Uses  key.' },
    { kind: 'strength', line: 5, text: 'Uses Key.' },
    { kind: 'tradeoff', line: 5, text: 'Uses key?' },
  ])
})

test('multiline citations skip invisible padding and delimiters inside the absolute UTF-16 span', () => {
  const prefix = 'log("🌱");\n  }\u200b\n\t\u0000\u0085\n  ]);\u3164\u{E0100} \n  '
  for (const token of ['値', 'متغیر', '🌿', '👩\u200d💻', '<-', '??', '::', 'return x']) {
    const block = prefix + token + '\nnext()'
    const scope = { ...target, to: target.from + block.length }
    const start = target.from + prefix.indexOf(';')
    const end = target.from + prefix.length
    const read = to => validateExplanation(JSON.stringify({
      ...response, ...scope, behavior: { ...behavior, from: start, to },
    }), scope, block, 8)
    assert.equal(read(scope.to)?.summary.line, 12, token)
    assert.equal(read(end + token.length)?.summary.line, 12, token)
    assert.equal(read(end), undefined)
    if (token === '🌿') assert.equal(read(end + 1), undefined)
  }
})

test('invisible padding cannot turn a closing brace into evidence', () => {
  for (const padding of ['\u200b', '\u0000', '\u009f', '\ufff9', '\u00ad', '\u200d', '\u2066', '\u3164', '\ufe0f', '\u{E0100}']) {
    const block = source + padding
    const scope = { ...target, to: target.from + block.length }
    const tradeoffs = [{ from: target.to - 1, to: scope.to, text: 'Uses a fixed value.' }]
    const raw = JSON.stringify({ ...response, ...scope, tradeoffs })
    assert.equal(validateExplanation(raw, scope, block, 4), undefined, padding.codePointAt(0).toString(16))
  }
})

for (const field of ['behavior', 'strengths', 'tradeoffs']) {
  test('requires a non-ignorable Unicode letter or number in ' + field, () => {
    for (const text of [
      ' }\u200b', '};', '() [] {},;', '\u3164]);\ufe0f', '...', '??', '—', '+=', '❤️', '👩\u200d💻',
      '±', '\u3164!', '\u115f…', '\u200b', '\u115f—\u1160', '\uffa0??', '\u0301', '∑', '🌱'.repeat(120),
    ]) {
      const claim = { ...behavior, text }
      assert.equal(validate({ ...response, [field]: field === 'behavior' ? claim : [claim] }), undefined, text)
    }
    for (const text of [
      '茶', 'مرحبا', 'Δ', '한글', '𐐀', '३', 'Ⅷ', '²', '👩\u200d💻 + x',
      '値を返す。', 'می\u200cخواند', '数量 👩\u200d💻', '?? ٣', '½', '\u3164…한',
    ]) {
      const claim = { ...behavior, text }
      const result = validate({ ...response, [field]: field === 'behavior' ? claim : [claim] })
      assert.equal((field === 'behavior' ? result.summary : result.insights[0]).text, text)
    }
  })
}

test('all claim types reject invisible text and retain the raw UTF-16 limit', () => {
  for (const text of [' \u200b\u00ad ', '\u200c\u200d', '\ufff9', '\u115f\u3164', '\ufe0f\u{E0100}', '\u{E0061}']) {
    const claim = { ...behavior, text }
    assert.equal(validate({ ...response, behavior: claim }), undefined)
    assert.equal(validate({ ...response, strengths: [claim] }), undefined)
    assert.equal(validate({ ...response, tradeoffs: [claim] }), undefined)
  }
  const exact = '𐐀'.repeat(120)
  assert.equal(validate({ ...response, behavior: { ...behavior, text: exact } })?.summary.text, exact)
  assert.equal(validate({ ...response, behavior: { ...behavior, text: exact + ' ' } }), undefined)
})

test('rejects a Go trade-off citing only the closing brace', () => {
  const block = 'func read(in <-chan int) int {\n  return <-in\n}'
  const scope = { ...target, to: target.from + block.length }
  const start = target.from + block.indexOf('return')
  const result = {
    ...response, ...scope,
    behavior: { from: start, to: start + 11, text: 'Reads from the channel.' },
    tradeoffs: [{ from: scope.to - 1, to: scope.to, text: 'The receive can block.' }],
  }
  assert.equal(validateExplanation(JSON.stringify(result), scope, block, 4), undefined)
  const receive = target.from + block.indexOf('<-in')
  result.tradeoffs[0] = { ...result.tradeoffs[0], from: receive, to: receive + 2 }
  assert.equal(validateExplanation(JSON.stringify(result), scope, block, 4)?.insights[0].line, 5)
})

test('distinguishes structural delimiters from expressions, Unicode and operators', () => {
  function check(excerpt) {
    const scope = { ...target, to: target.from + excerpt.length }
    const claim = { ...behavior, from: scope.from, to: scope.to }
    return validateExplanation(JSON.stringify({ ...response, ...scope, behavior: claim }), scope, excerpt, 1)
  }
  for (const span of ['};', '  } ;\n', '({', ']);', ',\n  })', '\t[\n']) assert.equal(check(span), undefined, span)
  for (const span of ['return f();', 'arr[i]', '"}"', '値', '🌿', '??', '!=', '++', '=>', '?.', '::']) {
    assert.ok(check(span), span)
  }
})

test('requires an exact request, revision and whole block with a bounded JSON envelope', () => {
  for (const raw of [null, {}, response, 'null', '[]', '{', JSON.stringify(response).padEnd(8193)]) {
    assert.equal(validateExplanation(raw, target, source, 4), undefined)
  }
  for (const change of [
    { requestId: 'b' }, { revision: 1 }, { revision: '0' }, { from: 16 }, { to: target.to - 1 },
    { action: 'open' }, { url: 'https://invalid.example' }, { path: '../other' }, { behavior: null },
    { strengths: undefined }, { tradeoffs: {} },
    { strengths: Array.from({ length: 4 }, (_, i) => ({ ...behavior, text: 'Point ' + i })) },
  ]) assert.equal(validate({ ...response, ...change }), undefined)
  assert.equal(validateExplanation(JSON.stringify(response), target, source + ' ', 4), undefined)
})

test('rejects the whole result for any invalid claim, action or split surrogate', () => {
  const tradeoff = { ...behavior, text: 'The value is fixed.' }
  const emoji = target.from + source.indexOf('🌿')
  for (const change of [
    { from: target.from - 1 }, { to: target.to + 1 }, { to: from }, { from: from + 7 },
    { from: from + 0.1 }, { to: String(from + 1) }, { from: from - 2, to: from },
    { to: emoji + 1 }, { from: emoji + 1, to: emoji + 2 },
    { text: '' }, { text: '  ' }, { text: 'x'.repeat(241) }, { text: '\u202efake' },
    { text: 'a\nb' }, { text: { html: '<img>' } }, { href: 'file:///a' }, { line: 42 },
    { onClick: 'open' }, { image: 'https://invalid.example' },
  ]) assert.equal(validate({ ...response, tradeoffs: [{ ...tradeoff, ...change }] }), undefined, JSON.stringify(change))
})
