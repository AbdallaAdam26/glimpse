import assert from 'node:assert/strict'

export async function incomingCallChecks(t, page, mount) {
  let key = 36500
  const current = () => page.evaluate(() => incomingCalls(contexts.at(-1)))
  const model = (callers, partial = false) => page.evaluate(block => incomingCalls(block), { callers, partial })

  await t.test('incoming maps use caller evidence only, keeping distinct lines, ties and partial status', async () => {
    const first = { name: 'load', line: 2, excerpt: 'read(1)' }
    const second = { name: 'load', line: 4, excerpt: 'read(2)' }
    const same = { name: 'check', line: 4, excerpt: 'read(2)' }
    assert.deepEqual(await model([second, first, same, first, second], true),
      { sites: [first, second, same], partial: true })
    assert.deepEqual(await model(undefined, true), { sites: [], partial: true })
    assert.deepEqual(await model([{ name: 'legacy', line: 7 }]),
      { sites: [{ name: 'legacy', line: 7, excerpt: '' }], partial: false })
    const sites = Array.from({ length: 12 }, (_, i) => ({ ...first, line: i + 1 }))
    assert.deepEqual(await model([...sites, first]), { sites, partial: false })
    assert.deepEqual(await model([{ ...first, line: 20 }, ...sites]), { sites, partial: true })
    assert.deepEqual(await model([{ ...first, line: 0 }, first]), { sites: [first], partial: true })
  })

  await t.test('folded leaf functions receive live caller excerpts after edits and undo in all languages', async () => {
    for (const [path, definition, caller, shadow] of [
      ['a.ts', 'function read() {}', 'function load() { read(1); read(2) }', 'function bad(read) { read() }'],
      ['a.py', 'def read(): pass', 'def load(): read(1); read(2)', 'def bad(read): read()'],
      ['a.rs', 'fn read() {}', 'fn load() { read(1); read(2); }', 'fn bad(read: fn()) { read(); }'],
    ]) {
      const text = [definition, caller, shadow].join('\r\n')
      await mount(text, path, ++key, false, 2, true)
      assert.deepEqual(await page.evaluate(() => contexts.at(-1).facts.filter(f => f.kind === 'call')), [])
      const expected = { sites: [{ name: 'load', line: 2, excerpt: caller }], partial: false }
      assert.deepEqual(await current(), expected, path)
      assert.ok(await page.evaluate(() => foldCount() > 0))
      await page.getByRole('button', { name: 'Source', exact: true }).click()
      await page.evaluate(() => {
        const from = view.state.doc.line(2).from + view.state.doc.line(2).text.indexOf('1')
        view.dispatch({ changes: { from, to: from + 1, insert: '3' } })
      })
      assert.equal(await page.evaluate(() => changes.at(-1)), text.replace('1', '3'))
      assert.deepEqual((await current()).sites, [{ name: 'load', line: 2, excerpt: caller.replace('1', '3') }])
      await page.getByRole('button', { name: 'Undo', exact: true }).click()
      assert.deepEqual(await current(), expected)
      await mount(text + '\r\n' + definition, path, ++key, false, 4, true)
      assert.deepEqual((await current()).sites, [], path)
    }
  })

  await t.test('incoming excerpts stay on the callee line and retain the call between long Unicode strings', async () => {
    const side = '🌿'.repeat(150)
    const lines = ['function read() {}', 'function load() {', '  "' + side + '"; read("' + side + '")',
      '  read(4)', '}']
    await mount(lines.join('\r\n'), 'long.js', ++key, false, 2, true)
    const { sites } = await current()
    assert.deepEqual(sites.map(s => [s.name, s.line]), [['load', 3], ['load', 4]])
    assert.equal(sites[1].excerpt, 'read(4)')
    assert.ok(sites[0].excerpt.length <= 160)
    assert.match(sites[0].excerpt, /^….*read\(".*…$/u)
    assert.doesNotMatch(sites[0].excerpt, /[\r\n\uD800-\uDFFF]/u)
  })
}
