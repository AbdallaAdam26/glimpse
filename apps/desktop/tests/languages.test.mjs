import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  bundle: true, write: false, format: 'esm', platform: 'browser', loader: { '.css': 'empty' },
  stdin: { resolveDir: join(import.meta.dirname, '../src'), loader: 'ts', contents: `
    export { Text } from '@codemirror/state'
    export { translatedLanguage, translatedReader } from './editor/moreLanguages'
    export { outline } from './editor/outline'
    export { translatedAt, translatedContext } from './editor/translatedContext'
    export { explainLocally } from './explain/local'
    export { pictureFor } from './explain/picture'
    export { lead } from './explain/story'` },
})
const app = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))

/** Explains the function around some code, just as the panel does when it's clicked. */
function explain(path, source, at) {
  const reader = app.translatedReader(path)
  const doc = app.Text.of(source.split('\n'))
  const tree = (reader.language ?? reader).parser.parse(source)
  const language = app.translatedLanguage(tree)
  const items = app.outline(doc, tree)
  const fn = app.translatedAt(doc, tree, language, source.indexOf(at))
  const block = fn && app.translatedContext(doc, tree, language, fn, 1)
  if (!block) return { items, block }
  const subject = { kind: 'block', title: block.name, from: block.line, to: block.endLine, code: '', chosen: false, block }
  const { summary, steps } = app.explainLocally(subject, items, path)
  const picture = app.pictureFor(source, path, block)
  return { source, items, block, summary, steps: steps.map(({ text, exit }) => [text, exit].filter(Boolean).join(' ')), picture, lead: picture && app.lead(picture) }
}

const sample = async name => {
  const source = await readFile(join(import.meta.dirname, 'fixtures/languages', name), 'utf8')
  return at => explain(name, source, at)
}
const names = ({ items }) => items.map(({ name, kind }) => kind + ' ' + name)

test('Go is drawn like the first languages', async () => {
  const at = await sample('shop.go')
  const valid = at('session, ok')
  assert.deepEqual(names(valid), ['struct Session', 'function Valid', 'function Price', 'method Remind', 'function total', 'method Save'])
  assert.equal(valid.lead, 'Uses `key` to find `session`, makes sure it’s there, then checks whether `session.ExpiresAt` is later than `now`.')
  assert.deepEqual(valid.picture.cases.map(item => item.good), ['`session` was found'])
  const marked = valid.picture.marks.map(({ from, to }) => valid.source.slice(from, to))
  assert.deepEqual(marked, ['key', 'now', 'session', 'key', 'session', 'now'])
  assert.ok(valid.steps[0].includes('Looks up `sessions[key]`.'))

  const remind = at('user.Email ==')
  assert.equal(remind.picture.loop.item, 'user')
  assert.equal(remind.picture.loop.into, 'sent')
  assert.deepEqual(remind.picture.rows.map(row => row.when), [undefined, '`user.Email` is empty', 'something went wrong'])

  const price = at('coupon.Expired')
  assert.deepEqual(price.picture.rows.map(row => row.does), ['answers `0`', 'answers `total(items)`',
    'stops with an error: “this coupon has run out”', 'answers `total(items) - coupon.Amount`'])
  assert.deepEqual(at('sum := 0').block.callers.map(caller => caller.name), ['Price', 'Price'])

  const save = at('s.mu.Lock').steps
  assert.ok(save.includes('Runs `s.mu.Unlock` at the very end.'))
  assert.ok(save.some(text => text.startsWith('Checks whether `order.State` is `Paid`, or `order.State` is `Shipped`.')))
})

test('Java knows the maps its class holds and which errors it catches', async () => {
  const at = await sample('Shop.java')
  const valid = at('sessions.get')
  assert.equal(valid.summary, 'Says whether a visit is still open.')
  assert.equal(valid.picture.kind, 'scene')
  assert.equal(valid.picture.lookup.list, 'sessions')
  assert.deepEqual(at('mailer.send').picture.rows.map(row => row.when), [undefined, '`user.email()` is missing', 'it fails with `MailException`'])
  const label = at('case PAID').steps
  assert.ok(label.includes('Checks whether `state` is `PAID`. If so, runs `ring`, then stops and answers `"Paid"`.'), label.join('\n'))
  assert.ok(!label.some(text => text.includes('runs on into')))
})

test('PHP is read from between HTML, with its own kinds of names', async () => {
  const at = await sample('shop.php')
  const valid = at('$sessionStore')
  assert.deepEqual(names(valid), ['class Mailer', 'method remind', 'method send', 'function valid', 'function price', 'function label'])
  assert.equal(valid.lead, 'Uses `$key` to find `$session`, makes sure it’s there, then checks whether `$session->expiresAt` is later than `$now`.')
  const remind = at('empty($user')
  assert.equal(remind.picture.loop.into, '$sent')
  assert.equal(remind.picture.rows[1].when, '`$user->email` is empty')
  assert.deepEqual(Object.keys(remind.picture.tones), ['$user', '$sent'])
  assert.deepEqual(at("mail($email, 'Hi')").block.callers.map(caller => caller.name), ['remind'])
})

test('C shows jumps, optional parts and lookups', async () => {
  const at = await sample('shop.c')
  const valid = at('cache_get')
  assert.equal(valid.summary, 'Says whether a visit is still open.')
  assert.equal(valid.picture.lookup.by, 'cache_get')
  const remind = at('send_mail')
  assert.equal(remind.picture, undefined)
  for (const text of ['Checks whether `send_mail(users[i].email)` isn’t `0`. If so, it jumps to `fail`.',
    'The next part is only built with `DEBUG`.', '`fail` starts here.']) assert.ok(remind.steps.includes(text), remind.steps.join('\n'))
})

test('C++ methods keep their class, and setting up an object counts as a step', () => {
  const source = 'class Box {\npublic:\n  Box(int a) : size_(a) {}\n  bool full() const { return size_ > 9; }\n  int size_;\n};\nint Box::grow(int by) {\n  return by;\n}\n'
  const made = explain('box.cpp', source, 'size_(a)')
  assert.deepEqual(names(made), ['class Box', 'method Box', 'method full', 'method Box::grow'])
  assert.deepEqual(made.steps, ['Fills in `size_`.'])
})

test('a Go error is only called one when it must be', () => {
  const go = body => explain('a.go', 'package a\nfunc run() error {\n' + body + '\n}\n', 'func')
  assert.deepEqual(go('\treturn nil').steps, ['Finishes without an error.'])
  assert.deepEqual(go('\terr := work()\n\treturn err').steps.at(-1), 'Answers `err`.')
  assert.equal(go('\tif err := work(); err != nil {\n\t\treturn err\n\t}\n\treturn nil').picture.rows[0].does, 'stops with an error: `err`')
})

test('leaving a case is never taken for leaving the loop around it', () => {
  const source = 'void run(int *all) {\n  for (int one : all) {\n    switch (one) {\n      case 1:\n        if (done) break;\n        go();\n      default:\n        stop();\n    }\n  }\n}\n'
  const { steps, picture } = explain('a.cpp', source, 'switch')
  assert.equal(picture, undefined)
  assert.ok(steps.includes('Checks whether `done` isn’t false, zero or missing. If so, it leaves this case.'), steps.join('\n'))
  assert.ok(steps.some(text => text.includes('or the case above runs on into this one')))
})

test('code that doesn’t parse is left alone', () => {
  assert.equal(explain('a.go', 'package a\nfunc run() {\n\tif {{\n}\n', 'func').block ?? null, null)
})
