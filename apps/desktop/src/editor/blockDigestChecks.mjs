import assert from 'node:assert/strict'
import { digestImportChecks } from './digestImportChecks.mjs'
import { promiseSettledChecks } from './promiseSettledChecks.mjs'
import { loopTimingChecks } from './loopTimingChecks.mjs'
import { loopAwaitChecks } from './loopAwaitChecks.mjs'
import { digestCallChecks } from './digestCallChecks.mjs'
import { digestInsightChecks } from './digestInsightChecks.mjs'

export async function blockDigestChecks(t, page, { mount, key }) {
  let id = 41200
  const read = async () => {
    await page.waitForFunction(() => digests.length > 0)
    return page.evaluate(() => digests.at(-1))
  }
  const open = async (text, path = 'blocks.ts', level = 4) => {
    await mount(text, path, ++id, true, level, true)
    await page.evaluate(() => browseBlocks(true))
    return read()
  }

  await promiseSettledChecks(t, page, { open, key })
  await loopTimingChecks(t, page, { open, key })
  await loopAwaitChecks(t, page, { open, key })
  await digestCallChecks(t, page, { open, key })
  await digestInsightChecks(t, page, { open, key })
  await digestImportChecks(t, page, { open, key })

  await t.test('Digest matches live Context for same-line TS functions, methods, arrows and complex bodies', async () => {
    const source = [
      'function read() { return 1 } class Service { read() { return 2 } }',
      'const pick = (x: number) => x, next = () => 3',
      'function outer() { function inner() { return 4 } return inner() }',
      'interface Reader { load(): number }',
    ].join('\n')
    const result = await open(source)
    assert.deepEqual(result, { partial: false, items: [
      { name: 'read', offset: 0, line: 1, summary: 'Returns 1.' },
      { name: 'read', offset: source.indexOf('read() { return 2'), line: 1, summary: 'Returns 2.' },
      { name: 'pick', offset: source.indexOf('pick'), line: 2, summary: 'Returns x.' },
      { name: 'next', offset: source.indexOf('next'), line: 2, summary: 'Returns 3.' },
      { name: 'outer', offset: source.indexOf('function outer'), line: 3 },
      { name: 'inner', offset: source.indexOf('function inner'), line: 3, summary: 'Returns 4.' },
      { name: 'load', offset: source.indexOf('load'), line: 4 },
    ] })
    for (const item of result.items) {
      const summary = await page.evaluate(({ line, offset, requestId }) => {
        jump({ line, offset, requestId })
        return contexts.at(-1)?.summary?.text
      }, { ...item, requestId: ++id })
      assert.equal(summary, item.summary, item.name)
    }
    assert.equal(await page.evaluate(() => digests.length), 1)
  })

  await t.test('Digest uses folded Python and Rust declarations without moving focus or changing the reader', async () => {
    for (const [path, rows, find, expected] of [
      ['lib.py', ['class Service:', '    @trace', '    def café(self, value):', '        return value'],
        'def café', 'Returns value.'],
      ['lib.rs', ['impl Service {', '    #[inline]', '    fn café(&self) {', '        item.unwrap_or(0)', '    }', '}'],
        'fn café', 'Calls unwrap_or on item with explicit value 0.'],
    ]) {
      await mount(rows.join('\r\n'), path, ++id, false, 2, false, false, undefined, undefined, true)
      const snapshot = () => page.evaluate(() => [sourceState(), foldOffsets(), view.state.selection.toJSON(),
        view.scrollDOM.scrollTop, view.hasFocus, changes, contexts, locations])
      await page.evaluate(() => { view.focus(); select([[3, 0]]) })
      const before = await snapshot()
      assert.ok(before[1].length)
      await page.evaluate(() => browseBlocks(true))
      assert.deepEqual(await read(), { partial: false, items: [
        { name: 'café', line: 3, offset: rows.join('\n').indexOf(find), summary: expected },
      ] })
      assert.deepEqual(await snapshot(), before)
    }
  })

  await t.test('Digest invalidates on unsaved edits, publishes only the latest revision and respects undo', async () => {
    const source = 'const label = "🌱"; function f() { return 1 }'
    const initial = await open(source, 'live.js')
    assert.equal(initial.items[0].offset, source.indexOf('function'))
    await page.evaluate(() => {
      view.focus()
      for (const value of [2, 3]) {
        const from = view.state.doc.length - 3
        view.dispatch({ changes: { from, to: from + 1, insert: String(value) } })
      }
    })
    await page.waitForFunction(() => digests.at(-1)?.items[0]?.summary === 'Returns 3.')
    assert.deepEqual(await page.evaluate(() => digests.map(d => d?.items[0]?.summary ?? null)),
      ['Returns 1.', null, null, 'Returns 3.'])
    assert.deepEqual(await page.evaluate(() => sourceState()), [source.replace('1', '3'), 1, 0])
    await key('ControlOrMeta+z')
    await page.waitForFunction(() => digests.at(-1)?.items[0]?.summary === 'Returns 1.')
    assert.deepEqual(await page.evaluate(() => digests.at(-1)), initial)
  })

  await t.test('Digest caps callable rows, rejects incomplete trees and cancels pending work on close', async () => {
    const many = Array.from({ length: 110 }, (_, n) => 'function f' + n + '() { return ' + n + ' }').join('\n')
    const digest = await open(many)
    assert.ok(digest.partial)
    assert.equal(digest.items.length, 100)
    assert.equal(digest.items[99].summary, 'Returns 99.')
    await page.evaluate(() => {
      browseBlocks(false)
      browseBlocks(true)
      browseBlocks(false)
      view.dispatch({ changes: { from: 0, insert: ' ' } })
    })
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal(await page.evaluate(() => digests.length), 1)
    const partial = await open('function busy() {' + 'work();'.repeat(33) + '}')
    assert.deepEqual(partial, { items: [{ name: 'busy', line: 1, offset: 0 }], partial: true })
    assert.deepEqual(await open('const a = 1'), { items: [], partial: false })
    assert.equal(await open('function broken('), null)
    assert.equal(await open(' '.repeat(128001)), null)
    assert.equal(await open('function a() {}', 'plain.txt'), null)
    assert.deepEqual(await open('def read(x: int) -> int: ...', 'lib.pyi'),
      { items: [{ name: 'read', offset: 0, line: 1 }], partial: false })
  })
}
