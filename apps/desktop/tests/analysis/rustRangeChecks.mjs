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

  await t.test('Rust preview checks preceding declarations independently of binding filters', async () => {
    const { outputFiles } = await build({
      absWorkingDir: import.meta.dirname + '/../../src/editor', entryPoints: ['rustRanges.ts'], bundle: true, write: false, format: 'esm',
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
