import assert from 'node:assert/strict'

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
