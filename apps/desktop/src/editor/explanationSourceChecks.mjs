import assert from 'node:assert/strict'
import { blockWalkthroughChecks } from './blockWalkthroughChecks.mjs'
import { explanationEvidenceChecks } from './explanationEvidenceChecks.mjs'

export async function explanationSourceChecks(t, page, { mount, sample }) {
  let id = 28100
  async function open(text, path = 'source.ts', level = 4) {
    await mount(text, path, ++id, false, level, true)
    await page.evaluate(() => {
      const pos = view.state.doc.toString().indexOf('read')
      select([[pos, pos]])
    })
    await page.waitForFunction(() => contexts.at(-1)?.name === 'read')
  }

  await explanationEvidenceChecks(t, page, open)
  await blockWalkthroughChecks(t, page, open)

  await t.test('Explanation isolates folded source and revalidates same-length unsaved edits', async () => {
    const before = 'const secret = "😀";\r\n'
    const text = before + sample + 'function other() {}'
    await open(text, 'source.ts', 3)
    const from = before.replace('\r\n', '\n').length
    const source = sample.trimEnd().replaceAll('\r\n', '\n')
    const expected = { source, line: 2, from, to: from + source.length, revision: 0 }
    assert.ok(await page.evaluate(() => foldCount()) > 0)
    assert.deepEqual(await page.evaluate(() => explanationSource('source.ts', sourceState()[0], contexts.at(-1))), expected)
    await page.evaluate(() => {
      window.previousBlock = contexts.at(-1)
      const from = view.state.doc.toString().indexOf('🌿')
      view.dispatch({ changes: { from, to: from + 2, insert: '🍃' } })
    })
    await page.waitForFunction(() => contexts.at(-1)?.revision === 1)
    assert.deepEqual(await page.evaluate(() => {
      const read = block => explanationSource('source.ts', sourceState()[0], block)
      return { stale: !!read(previousBlock), current: read(contexts.at(-1)) }
    }), { stale: false, current: { ...expected, source: source.replace('🌿', '🍃'), revision: 1 } })
  })

  await t.test('Explanation starts at the validated decorator line with mixed endings', async () => {
    const body = '@logged\r\ndef read():\r    return "🍃"'
    const text = '\r\n' + body + '\nother = 1'
    await open(text, 'source.py')
    const source = body.replace(/\r\n?/g, '\n')
    assert.deepEqual(await page.evaluate(text => explanationSource('source.py', text, contexts.at(-1)), text),
      { source, line: 2, from: 1, to: 1 + source.length, revision: 0 })
  })

  async function exact(path, prefix, declaration, suffix) {
    await open(prefix + declaration + suffix, path)
    const actual = await page.evaluate(path =>
      explanationSource(path, sourceState()[0], contexts.at(-1)), path)
    const before = prefix.replace(/\r\n?/g, '\n')
    const source = declaration.replace(/\r\n?/g, '\n')
    assert.deepEqual(actual, {
      source, line: before.split('\n').length, from: before.length,
      to: before.length + source.length, revision: 0,
    })
  }

  await t.test('Python isolates stacked decorators and the method docstring from sibling comments and decorators', async () => {
    await exact('box.py',
      'class Box:\r\n    @before\r\n    def first(self): return "🌱"\r\n    # outside\r\n    ',
      '@classmethod\r\n    @logged("🍃")\r\n    def read(cls):\r\n        """Inside."""\r\n        return cls',
      '\r\n    # next method\r\n    @after\r\n    def last(self): pass')
  })

  await t.test('Rust includes only the active impl method attributes and excludes separate doc comments', async () => {
    await exact('box.rs',
      '#[cfg(test)] impl Box {\r\n    #[cold] fn first() {}\r\n    /// Separate docs 🌱\r\n    ',
      '#[inline]\r\n    #[must_use]\r\n    pub fn read(&self) -> usize { 42 }',
      ' /* outside */ #[deprecated] fn last() {}\r\n}')
    assert.ok(await page.evaluate(() => contexts.at(-1).sourceRanges.some(r => r.kind === 'documentation')))
    await exact('docs.rs',
      'impl Box {\n    /// Separate docs\n    ',
      '#[inline]\n    /// Within the attribute list\n    fn read(&self) {}',
      '\n    /// Next method\n    fn last() {}\n}')
  })

  await t.test('JavaScript excludes same-line neighbors, separate JSDoc and a referenced definition', async () => {
    await exact('box.js',
      'function first() { return "🌱" } /** Separate docs */ ',
      'export function read() { return first() }',
      ' /* outside */ function last() {}')
    assert.deepEqual(await page.evaluate(() => contexts.at(-1).sourceRanges.map(r => r.kind)),
      ['block', 'documentation', 'definition'])
  })

  await t.test('TypeScript isolates same-line decorated methods and individual comma-separated bindings', async () => {
    await exact('box.ts',
      'class Box { @before first() {} /** Separate docs */ ',
      '@logged read(): string { return "🍃" }',
      ' /* outside */ @after last() {} }')
    await exact('bindings.ts',
      'const first = "🌱", /* outside */ ',
      'read = (n: number) => n + 1',
      ', last = "outside";')
  })

  await t.test('Explanation refuses incomplete, duplicate, altered and untracked ranges', async () => {
    await open(sample)
    assert.deepEqual(await page.evaluate(() => {
      const block = contexts.at(-1)
      const read = (value = block) => !!explanationSource('source.ts', sourceState()[0], value)
      const range = block.sourceRanges[0]
      const accepted = [read(), read({ ...block })]
      for (const patch of [
        { partial: true }, { rangesPartial: true }, { revision: 2 }, { sourceRanges: [] },
        { sourceRanges: [range, range] }, { sourceRanges: [{ ...range, from: range.from + 1 }] },
      ]) {
        const original = { ...block }
        Object.assign(block, patch)
        accepted.push(read())
        Object.assign(block, original)
      }
      return accepted
    }), [true, false, false, false, false, false, false, false])
  })

  await t.test('Explanation enforces UTF-8 bytes and rejects unpaired surrogates', async () => {
    const head = 'function read() { /*'
    const tail = '*/ }'
    const size = 128 * 1024 - head.length - tail.length
    const exact = '🍃'.repeat(Math.floor(size / 4)) + 'a'.repeat(size % 4)
    for (const [body, allowed] of [[exact, true], [exact + 'a', false], ['\ud800', false]]) {
      await open(head + body + tail)
      assert.equal(await page.evaluate(() => !!explanationSource('source.ts', sourceState()[0], contexts.at(-1))), allowed)
    }
  })
}
