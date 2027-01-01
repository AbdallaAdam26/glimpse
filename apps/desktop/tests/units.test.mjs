import assert from 'node:assert/strict'
import { test } from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  bundle: true, format: 'esm', write: false, platform: 'neutral', mainFields: ['module', 'main'],
  banner: { js: 'globalThis.navigator ??= { platform: "" };' },
  external: ['react'],
  stdin: { resolveDir: import.meta.dirname + '/../src', loader: 'ts', contents: `
    export { clamp, readPreferences } from './preferences'
    export { shortcutFor } from './shortcuts'
    export { rankFiles } from './shell/rank'
    export { parameters, shorten } from './explain/local'
    export { answer, assertion, condition } from './explain/plain'
    export { subjectFor } from './explain/subject'
    export { a, choicesIn, pictureFor } from './explain/picture'
    export { exampleKeys, gap, holds, scaleFor, triesFor } from './explain/example'
    export { isPerson, lead, spoken, status, thingFor } from './explain/story'
    export { withChoices } from './explain/local'
    export { detectIndent } from './code/indent'
    export { languageName } from './code/languageName'
  ` },
  plugins: [{ name: 'react', setup(build) {
    build.onResolve({ filter: /^react$/ }, () => ({ path: 'react', namespace: 'stub' }))
    build.onLoad({ filter: /./, namespace: 'stub' }, () => ({ contents: 'export const useState = 0, useEffect = 0' }))
  } }],
})
const { clamp, readPreferences, shortcutFor, rankFiles, parameters, shorten, answer, assertion, condition, detectIndent, subjectFor, languageName, a, pictureFor, choicesIn, withChoices, exampleKeys, gap, holds, scaleFor, triesFor, isPerson, lead, spoken, status, thingFor } =
  await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))

test('Saved preferences survive, and damaged ones fall back to safe values', () => {
  const defaults = readPreferences(null)
  assert.equal(defaults.depth, 'simple')
  assert.deepEqual(readPreferences('not json'), defaults)
  assert.deepEqual(readPreferences('null'), defaults)
  assert.deepEqual(readPreferences('{"fontSize":"big","wrap":1,"depth":"x","extra":true}'), defaults)
  const saved = readPreferences('{"fontSize":900,"panelWidth":1,"depth":"deep","wrap":true}')
  assert.deepEqual([saved.fontSize, saved.panelWidth, saved.depth, saved.wrap], [22, 280, 'deep', true])
  // Sizes saved before the starting layout changed move along, unless the reader had picked them.
  const old = readPreferences('{"explorerWidth":232,"panelWidth":500,"wrap":false}')
  assert.deepEqual([old.explorerWidth, old.panelWidth, old.wrap], [defaults.explorerWidth, 500, true])
  assert.equal(readPreferences('{"wrap":false,"layout":2}').wrap, false)
  assert.equal(clamp('fontSize', 12.6), 13)
})

test('Shortcuts use Command on a Mac and Control elsewhere', () => {
  const press = (key, more = {}) => ({ key, code: 'Key' + key.toUpperCase(), metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...more })
  assert.equal(shortcutFor(press('p', { metaKey: true }), true), 'files')
  assert.equal(shortcutFor(press('p', { ctrlKey: true }), true), undefined)
  assert.equal(shortcutFor(press('p', { ctrlKey: true }), false), 'files')
  assert.equal(shortcutFor(press('F', { metaKey: true, shiftKey: true }), true), 'text')
  assert.equal(shortcutFor(press('f', { metaKey: true }), true), undefined)
  assert.equal(shortcutFor(press('∫', { metaKey: true, altKey: true, code: 'KeyB' }), true), 'panel')
  assert.equal(shortcutFor(press('-', { ctrlKey: true, code: 'Minus' }), true), 'back')
  assert.equal(shortcutFor(press('_', { ctrlKey: true, shiftKey: true, code: 'Minus' }), true), 'forward')
  assert.equal(shortcutFor(press('p'), true), undefined)
})

test('File search puts names before folders and hides loose matches when there are close ones', () => {
  const paths = ['src/app/session-store.ts', 'src/session.ts', 'src/session/index.ts', 'docs/old-session.md', 'src/sees.ts']
  assert.deepEqual(rankFiles(paths, 'Session.ts'), ['src/session.ts'])
  assert.deepEqual(rankFiles(paths, 'session'), ['src/session.ts', 'src/app/session-store.ts', 'docs/old-session.md', 'src/session/index.ts'])
  assert.deepEqual(rankFiles(paths, 'app store'), ['src/app/session-store.ts'])
  assert.ok(rankFiles(paths, 'sssn').includes('src/session.ts'))
  assert.deepEqual(rankFiles(paths, 'zzz'), [])
  assert.equal(rankFiles(paths, '', 2).length, 2)
})

test('Parameter names come out of signatures in every parsed language', () => {
  for (const [signature, names] of [
    ['function f(a: Map<string, number>, { b, c }: X, ...rest: T[])', ['a', 'rest']],
    ['const f = (done: (error: Error) => void, retries = 3) =>', ['done', 'retries']],
    ['def f(self, name: str = "a, b", *args, **kwargs):', ['name', 'args', 'kwargs']],
    ['fn f(&self, mut path: &Path, count: usize) -> Result<(), E>', ['path', 'count']],
    ['constructor(private readonly store: Store)', ['store']],
    ['function f()', []], ['class A', []],
  ]) assert.deepEqual(parameters(signature), names, signature)
})

test('The panel explains a highlight, then the block around the caret, then the file', () => {
  const text = 'const a = 1\nfunction run() {\n  go()\n}\n'
  const block = { name: 'run', line: 2, endLine: 4 }
  const items = [{ name: 'run', kind: 'function', line: 2, endLine: 4 }]
  const pick = (line, selection, current = block) => subjectFor('/a/run.ts', text, { line, selection }, current, items)
  assert.deepEqual([pick(1).kind, pick(1).title, pick(1).to], ['file', 'run.ts', 5])
  assert.deepEqual([pick(3).kind, pick(3).title, pick(3).code], ['block', 'run', 'function run() {\n  go()\n}'])
  const inside = pick(3, { from: 3, to: 3, text: 'go()' })
  assert.deepEqual([inside.kind, inside.title, inside.block], ['lines', 'Line 3', block])
  assert.equal(pick(4, { from: 2, to: 4, text: 'function run() {\n  go()\n}' }).kind, 'block')
  assert.equal(pick(4, { from: 1, to: 4, text: text.trim() }).block, block)
  assert.equal(pick(3, { from: 3, to: 3, text: 'go' }).kind, 'block', 'one word is not a question')
})

test('Languages are named for the explanation', () => {
  assert.equal(languageName('/a/b.ts'), 'TypeScript')
  assert.equal(languageName('/a/b.py'), 'Python')
  assert.equal(typeof languageName('/a/Makefile'), 'string')
})

test('Conditions become everyday words only when the meaning is certain', () => {
  for (const [text, said] of [
    ['!session || typeof session !== "object"', '`session` is empty or false, or `session` isn’t an object'],
    ['!("expiresAt" in session)', '`session` has no `expiresAt`'],
    ['entry === undefined', '`entry` is missing'], ['value is not None', '`value` isn’t missing'],
    ['items.length === 0', '`items` is empty'], ['a.b > 3', '`a.b` is more than `3`'],
    ['user.isAdmin', '`user.isAdmin` is true'], ['not ready(x)', '`ready(x)` isn’t true'],
    ['x.is_none()', '`x` is missing'], ['!x.is_empty()', '`x` isn’t empty'], ['x.is_some()', '`x` isn’t missing'],
    ['a || b || c || d', undefined], ['!(a && b)', undefined], ['0 < x < 9', undefined], ['x => x > 1', undefined],
    ['name === "a || b"', '`name` is `"a || b"`'],
  ]) assert.equal(condition(text), said, text)
  assert.equal(condition('ready', true), '`ready` is true')
})

test('Results are described without guessing', () => {
  for (const [value, said] of [['false', 'no'], ['True', 'yes'], ['', 'nothing'], ['null', 'nothing'],
    ['expiry > now', 'yes if `expiry` is more than `now`, and no otherwise'], ['a > b ? 1 : 2', '`a > b ? 1 : 2`'],
    ['first || last', '`first || last`'], ['x => x > 1', '`x => x > 1`']]) assert.equal(answer(value), said, value)
})

test('The short version keeps checks and results before plain calls', () => {
  const steps = ['do', 'do', 'check', 'do', 'repeat', 'do', 'do', 'end'].map((kind, index) => ({ kind, from: index + 1 }))
  assert.deepEqual(shorten(steps).map(step => step.from), [3, 5, 8])
  assert.equal(shorten(steps.slice(0, 6)).length, 6)
})

test('Tab uses the indentation a file already has', () => {
  assert.equal(detectIndent('a {\n  b {\n    c\n  }\n}'), '  ')
  assert.equal(detectIndent('/**\n * Note\n */\nfn a() {\n    b();\n}\nfn c() {\n    d();\n}'), '    ')
  assert.equal(detectIndent('func a() {\n\tb()\n}'), '\t')
  assert.equal(detectIndent(''), '  ')
})

test('Assertions say what has to be true', () => {
  const said = [
    ['assert_eq', 'read(a, 4).unwrap(), "x"', '`read(a, 4)` equals `"x"`'],
    ['assert_eq', 'read::<u8, Vec<u16>>(), 1 << 2', '`read::<u8, Vec<u16>>()` equals `1 << 2`'],
    ['assert_ne', 'a, b', '`a` is different from `b`'],
    ['assert', 'check("x", 3).is_err()', '`check("x", 3)` fails'],
    ['assert', '!names.is_empty(), "no names"', '`names` isn’t empty'],
    ['assert', 'saved.connected', '`saved.connected` is true'],
    ['assert', 'a.is_ok() && b.is_ok()', '`a.is_ok()` is true, and `b.is_ok()` is true'],
  ]
  for (const [macro, source, expected] of said) assert.equal(assertion(macro, source), expected)
})

const draw = (text, name = 'f', path = '/a/b.ts', more = {}) => {
  const line = text.split('\n').findIndex(row => row.includes(name)) + 1
  return pictureFor(text, path, { name, line, endLine: text.split('\n').length, signature: '', facts: [], ...more })
}

test('A lookup, the thing it finds and a comparison become one picture', () => {
  const text = `export function f(key: string, cache: Map<string, string>, now: number) {
  const session = readCache(cache, key)
  if (!session || typeof session !== "object") return false
  if (!("expiresAt" in session)) return false
  const expiry = session.expiresAt
  if (typeof expiry !== "number") return false
  return expiry > now
}`
  const picture = draw(text)
  assert.equal(picture.kind, 'scene')
  assert.deepEqual([picture.lookup.list, picture.lookup.key, picture.lookup.result, picture.lookup.by], ['cache', 'key', 'session', 'readCache'])
  assert.deepEqual(picture.object.fields, [{ name: 'expiresAt', alias: 'expiry', compared: true }])
  assert.deepEqual(picture.cases.map(item => [item.at, item.line, item.text]),
    [['lookup', 3, 'answers no'], ['object', 4, 'answers no'], ['object', 6, 'answers no']])
  assert.deepEqual([picture.compare.time, picture.compare.moves], [true, 'right'])
  assert.deepEqual(picture.tones, { key: 1, session: 2, expiry: 3, now: 4 })
  for (const { from, to, tone } of picture.marks) assert.equal(picture.tones[text.slice(from, to)], tone)
  assert.equal(picture.marks.length, 12)
})

test('Loops show every way one turn can go', () => {
  const picture = draw(`function f(users) {
  const sent = []
  for (const user of users) {
    if (!user.email) continue
    try {
      await mailer.send(user.email)
      sent.push(user.id)
    } catch (error) { log.error(error) }
  }
  return sent
}`)
  assert.deepEqual(picture.loop, { item: 'user', named: true, before: undefined, list: 'users', into: 'sent', line: 3 })
  assert.deepEqual(picture.rows.map(row => [row.stop, row.ends]), [[2, 'through'], [0, 'left'], [1, 'failed']])
  assert.deepEqual([picture.rows[1].when, picture.rows[1].does, picture.rows[0].line], ['`user.email` is empty or false', 'skips to the next one', 7])
  assert.deepEqual([thingFor(picture), status(picture.rows[0]), lead(picture)], ['mail', 'Sent', 'Goes through `users`, one `user` at a time. If one fails, the rest still get their turn.'])
  const early = draw('function f(items) {\n  for (const item of items) {\n    if (item.ok) return item\n  }\n}')
  assert.ok(early.rows.at(-1).halts, 'nothing is drawn after the turn that ends the loop')
})

test('Checks show where each way out leaves, in every language', () => {
  const picture = draw("function f(items, coupon) {\n  if (!items.length) return 0\n  if (coupon.old) throw new Error('Too late')\n  return total(items)\n}")
  assert.deepEqual(picture.rows.map(row => [row.when, row.does]), [['`items` is empty', 'answers `0`'],
    ['`coupon.old` has a value', 'stops with an error: “Too late”'], [undefined, 'answers `total(items)`']])
  const branchFlow = { guards: [{ condition: 'size < 0', line: 2, exit: { kind: 'throw', label: 'raise ValueError("size")', line: 3 } }],
    fallback: { kind: 'return', label: 'return size', line: 4 } }
  const python = 'def f(size):\n    if size < 0:\n        raise ValueError("size")\n    return size\n'
  const other = draw(python, 'f', '/a/b.py', { endLine: 4, signature: 'def f(size):', branchFlow })
  assert.equal(other.rows[0].when + ', ' + other.rows[0].does, '`size` is less than `0`, stops with an error: “size”')
  assert.deepEqual(other.marks.map(({ from, to }) => python.slice(from, to)), ['size', 'size', 'size'], 'the word inside quotes stays plain')
})

test('Code that isn’t fully understood gets no picture', () => {
  for (const body of [
    'if (a) b = 1\n  return b', 'while (a) go()\n  return a', 'switch (a) { case 1: go() }\n  if (!a) return 1\n  return 2',
    'try { go() } finally { stop() }\n  if (a) return 1\n  return 2', 'if (a) { if (b) go(); return 1 }\n  return 2', 'return a',
    'const x = api.get(a)\n  return x', 'a && go()\n  if (!b) return 1\n  return 2',
    'try { if (!a) throw new Error("no"); go() } catch (error) { return 1 }\n  return 2', 'for (const x of a) { if (x) y = 1 }', 'for (const x of a) { while (x) go() }',
  ]) assert.equal(draw('function f(a, b) {\n  ' + body + '\n}'), undefined, body)
  assert.equal(draw('const = function f( {'), undefined)
  assert.equal(pictureFor('', '/a/b.ts', null), undefined)
})

test('Dragging a value gives the same answer the code would', () => {
  for (const [operator, answers] of [['>', [false, false, true]], ['>=', [false, true, true]], ['<', [true, false, false]], ['<=', [true, true, false]]]) {
    const left = { left: 'size', right: '25', operator, moves: 'left', fixed: 25, time: false }
    assert.deepEqual([10, 25, 40].map(value => holds(left, value, 25)), answers, operator)
    assert.deepEqual([40, 25, 10].map(value => holds({ ...left, moves: 'right' }, value, 25)), answers, operator)
    const scale = scaleFor(left)
    assert.ok(holds(left, scale.start, scale.still) && scale.start > scale.min && scale.start < scale.max)
  }
  const time = { left: 'expiry', right: 'now', operator: '>', moves: 'right', time: true }
  assert.equal(gap(time, 15, 17.5), '`expiry` is 2 h 30 min after `now`')
  assert.equal(gap(time, 18, 17.5), '`expiry` is 30 min before `now`')
  assert.equal(gap(time, 17.5, 17.5), '`expiry` and `now` are the same')
  assert.deepEqual(exampleKeys({ key: 'theme', literal: true }).found, 'theme')
})

test('Nothing around a loop or at the end of a check is left out', () => {
  const loop = draw('function f(items) {\n  reset()\n  for (const [id, item] of items) {\n    save(id, item)\n  }\n  close()\n}')
  assert.deepEqual([loop.loop.before, loop.loop.named, loop.end.text], ['runs `reset`', false, 'runs `close`'])
  const failing = draw('function f(a) {\n  if (a) return 1\n  throw new Error(`No ${a} here`)\n}')
  assert.deepEqual([failing.rows[1].ends, failing.rows[1].does], ['failed', 'stops with an error: “No … here”'])
  const tangled = draw('function f(a) {\n  if (/^[a-z]+$/.test(a)) return 1\n  return 2\n}')
  assert.equal(tangled.rows[0].when, 'the check on line 2 passes')
})

test('The words and drawings follow the names in the code', () => {
  assert.equal(spoken('expiresAt'), 'expires at')
  assert.deepEqual(['user', 'order', 'file'].map(a), ['a user', 'an order', 'a file'])
  assert.deepEqual(['user', 'newCustomer', 'userId', 'order'].map(isPerson), [true, true, false, false])
  const loop = item => thingFor(draw('function f(all) {\n  for (const ' + item + ' of all) {\n    go(' + item + ')\n  }\n}'))
  assert.deepEqual(['user', 'file', 'order', 'token', 'day', 'x'].map(loop), ['person', 'page', 'box', 'ticket', 'date', 'card'])
  const compare = { left: 'size', right: '25', operator: '<=', moves: 'left', fixed: 25, time: false }
  assert.deepEqual(triesFor(compare).map(value => holds(compare, value, 25)), [true, true, false])
  assert.equal(new Set(triesFor({ ...compare, right: '1', fixed: 1 })).size, 3)
})

test('Steps that only sometimes run say so', () => {
  const text = 'function f(a) {\n  if (a.ok) {\n    go()\n    stay()\n  } else {\n    stop()\n  }\n  if (!a) return 1\n  if (a.late) warn()\n}'
  const choices = choicesIn(text, '/a/b.js', { name: 'f', line: 1, endLine: 10, signature: '', facts: [] })
  assert.deepEqual(choices.map(({ from, to, otherwise }) => [from, to, otherwise]), [[2, 5, 5], [9, 9, undefined]])
  const steps = withChoices([{ kind: 'do', label: 'Run', text: 'Runs `warn`.', from: 9, to: 9 }], choices, { from: 1, to: 10 })
  assert.deepEqual(steps.map(step => step.text), ['Checks whether `a.ok` has a value.', 'Only if `a.late` has a value: runs `warn`.'])
  assert.equal(steps[0].exit, 'Only then does the code on lines 3–4 run. If not, it goes to line 5.')
})
