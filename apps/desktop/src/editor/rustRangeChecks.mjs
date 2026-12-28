import assert from 'node:assert/strict'
import { rustLanguage } from '@codemirror/lang-rust'
import { Text } from '@codemirror/state'
import { build } from 'esbuild'

export async function rustRangeChecks(t, page, { mount, click }) {
  let id = 12700
  async function open(text, level = 4, line = 1) {
    await mount(text, 'lib.rs', ++id, false, level, true)
    if (line !== 1) await page.evaluate(n => {
      const pos = view.state.doc.line(n).from
      select([[pos, pos]])
    }, line)
    await page.waitForFunction(() => contexts.at(-1)?.name === 'run')
    return page.evaluate(() => contexts.at(-1))
  }
  const root = 'fn run() { read(); }'
  const read = 'fn read() {}'
  const definitions = block => block.sourceRanges.filter(range => range.kind === 'definition')

  await t.test('Rust preview offers whole direct definitions once without leaking them into isolation', async () => {
    const body = 'fn run() {\r\n    café(); run(); café();\r\n    r#type();\r\n}'
    const target = 'pub fn café() {\r\n    leaf("🌱");\r}'
    const raw = 'fn r#type() {}'
    const text = [raw, body, '/// Target docs', target, 'fn leaf(s: &str) {}'].join('\r\n')
    const block = await open(text, 2, 2)
    assert.deepEqual(definitions(block).map(r => [r.label, r.line, r.endLine]), [['café', 7, 9], ['r#type', 1, 1]])
    assert.equal(block.rangesPartial, false)
    assert.deepEqual(await page.evaluate(text => contexts.at(-1).sourceRanges.map(r => sliceSource(text, r)), text),
      [body, target, raw])
    assert.ok(await page.evaluate(() => foldCount() > 0))
    await page.evaluate(text => isolate('lib.rs', text), text)
    assert.equal(await page.evaluate(() => isolatedText()), body)
    await page.evaluate(() => isolate())
  })

  await t.test('Rust preview refreshes unsaved definitions and drops stale bindings on equal-length edits', async () => {
    const text = root + '\r\n' + read
    await open(text)
    const current = () => page.evaluate(() => contexts.at(-1))
    const stale = await page.evaluate(() => {
      const old = contexts.at(-1)
      const from = view.state.doc.line(2).from + 3
      view.dispatch({ changes: { from, to: from + 4, insert: 'gone' } })
      return callPath('lib.rs', sourceState()[0], old)
    })
    assert.equal(stale, null)
    assert.deepEqual(definitions(await current()), [])
    await click('Undo')
    assert.equal(definitions(await current())[0].label, 'read')
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.length - 1, insert: '\n    act();\n' } }))
    assert.equal(await page.evaluate(() => sliceSource(sourceState()[0], contexts.at(-1).sourceRanges[1])),
      'fn read() {\r\n    act();\r\n}')
  })

  await t.test('Rust preview checks preceding declarations independently of binding filters', async () => {
    const { outputFiles } = await build({
      absWorkingDir: import.meta.dirname, entryPoints: ['rustRanges.ts'], bundle: true, write: false, format: 'esm',
    })
    const { rustRanges } = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
    for (const [lines, ambiguous] of [
      [[root, 'fn other() {} ' + read], true],
      [['fn other() {} /* gap */ ' + root, read], true],
      [['/* header */ ' + root, '/* helper */ ' + read], false],
    ]) {
      const doc = Text.of(lines)
      const items = rustLanguage.parser.parse(doc.toString()).topNode.getChildren('FunctionItem')
      const fn = name => items.find(item => doc.sliceString(item.from, item.to) === name)
      const ranges = rustRanges(doc, fn(root), 'run', new Set([{ fn: fn(read), name: 'read' }]))
      assert.deepEqual(definitions(ranges).map(r => r.label), ambiguous ? [] : ['read'], doc.toString())
      assert.equal(ranges.rangesPartial, ambiguous)
    }
  })

  await t.test('Rust preview rejects ambiguous declaration lines, invalid syntax and unverified calls', async () => {
    for (const text of [root + ' fn other() {}\n' + read, root + '\n' + read + ' fn other() {}']) {
      const block = await open(text)
      assert.deepEqual(definitions(block), [])
      assert.equal(block.rangesPartial, true)
    }
    for (const text of [
      root + '\n' + read + '\nfn r#read() {}', root + '\nfn read() {',
      root + '\n#[cfg(test)]\n' + read, 'fn run(read: fn()) { read(); }\n' + read,
      'fn run() { let f = || read(); obj.read(); }\n' + read,
    ]) assert.deepEqual(definitions(await open(text)), [], text)
  })

  await t.test('Rust preview counts docs against support limits and finds calls beyond clipped facts', async () => {
    const late = await open('fn run() { ' + 'other();'.repeat(33) + 'read(); }\n' + read)
    assert.equal(late.partial, true)
    assert.equal(late.rangesPartial, false)
    assert.equal(definitions(late)[0].label, 'read')
    const names = Array.from({ length: 16 }, (_, i) => 'a' + i)
    const block = await open(['/// Docs', 'fn run() { ' + names.map(n => n + '();').join(' ') + ' }',
      ...names.map(n => 'fn ' + n + '() {}')].join('\n'), 4, 2)
    assert.equal(block.sourceRanges.length, 17)
    assert.equal(block.rangesPartial, true)
    assert.deepEqual(definitions(block).map(r => r.label), names.slice(0, 15))
    const padded = (name, size) => ('fn ' + name + '() {').padEnd(size - 1) + '}'
    const large = await open(['fn run() { big(); a(); b(); read(); }', padded('big', 32769),
      padded('a', 32768), padded('b', 32768), read].join('\n'))
    assert.deepEqual(definitions(large).map(r => [r.label, r.to - r.from]), [['a', 32768], ['b', 32768]])
    assert.equal(large.rangesPartial, true)
  })
}
