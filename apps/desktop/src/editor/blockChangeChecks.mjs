import assert from 'node:assert/strict'

export async function blockChangeChecks(t, page, mount) {
  let key = 1700
  const open = async (text, needle, path = '/work/source.ts') => {
    await mount(text, path, ++key, false, 2, true)
    const name = await page.evaluate(({ text, needle, path }) => {
      const pos = view.state.doc.toString().indexOf(needle)
      if (pos < 0) throw Error(needle)
      select([[pos, pos]])
      const block = contexts.at(-1)
      window.compareBlock = (original, current = text, snapshot = block, file = path) =>
        blockChanges(file, original, current, snapshot)
      return block?.name
    }, { text, needle, path })
    assert.ok(name)
  }
  const compare = original => page.evaluate(source => compareBlock(source), original)
  const call = (label, line) => ({ kind: 'call', label, line })

  await t.test('folded changes compare multisets in source order and ignore shifted lines and call targets', async () => {
    const original = 'function ping() {}\r\nfunction read() {\r  ping()\n  drop()\n  drop()\n  return 1\n}'
    const current = '\nfunction ping() {}\nfunction read() {\n  drop()\n  ping()\n  ping()\n  return 2\n}'
    await open(current, 'read()')
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await compare(original), {
      added: [{ ...call('ping', 6), targetLine: 2, targetOffset: 10 }, { kind: 'return', label: 'return 2', line: 7 }],
      removed: [call('drop', 5), { kind: 'return', label: 'return 1', line: 6 }],
    })
    assert.deepEqual(await compare('\r\n' + current), { added: [], removed: [] })
    assert.equal(await page.evaluate(() => changes.length), 0)
  })

  await t.test('same-line methods, nested functions and assigned arrows match only their qualified owner', async () => {
    for (const [path, text] of [
      ['two.js', 'class A { read(){ keep() } } class B { read(){ after() } }'],
      ['two.ts', 'function a(){ function read(){ keep() } } function b(){ function read(){ after() } }'],
      ['two.tsx', 'export const read = () => { after(); return <View/> }'],
      ['two.jsx', 'const obj = { read() { after() } }'],
    ]) {
      await open(text, 'after()', path)
      const before = text.replace('after()', 'before()')
      assert.deepEqual(await compare(before), { added: [call('after', 1)], removed: [call('before', 1)] })
      assert.equal(await compare(before.replace(/class B|function b|const read|const obj/, '$&Other')), null)
    }
  })

  await t.test('decorated Python methods keep Unicode scopes, skip nested facts and preserve raise lines', async () => {
    const text = 'class A:\n    def lire(self): pass\nclass Café:\n    @trace\n    def lire(self):\n        def inner(): skip()\n        raise New()'
    await open(text, '@trace', 'mod.py')
    const before = text.slice(text.indexOf('class Café')).replace('skip()', 'ignored()').replace('raise New()', 'return old()')
    assert.deepEqual(await compare(before), {
      added: [{ kind: 'throw', label: 'raise New()', line: 7 }, call('New', 7)],
      removed: [{ kind: 'return', label: 'return old()', line: 5 }, call('old', 5)],
    })
    assert.equal(await compare(before.replace('Café', 'Cafe')), null)
    assert.equal(await compare('class Café: pass\n' + before), null)
    assert.equal(await compare(before + '\n    def lire(self): pass'), null)
    assert.equal(await compare(before + '\n    if flag:\n        def lire(self): pass'), null)
    assert.equal(await compare(before + '\n    lire = other'), null)
    assert.equal(await compare(before + '\n    def broken('), null)
  })

  await t.test('live comparisons validate edits against the emitted snapshot, including equal-length owner changes', async () => {
    const text = 'class A { run(){ read() } }'
    await open(text, 'run()')
    const result = await page.evaluate(original => {
      const stale = contexts.at(-1)
      view.dispatch({ changes: { from: 6, to: 7, insert: 'B' } })
      const current = view.state.doc.toString()
      const fresh = contexts.at(-1)
      const saved = current.replace('read()', 'prior()')
      return [compareBlock(saved, current, stale), compareBlock(original, current, fresh),
        compareBlock(saved, current, fresh)]
    }, text)
    assert.deepEqual(result, [null, null, { added: [call('read', 1)], removed: [call('prior', 1)] }])
  })

  await t.test('ambiguous, anonymous, incomplete, oversized and stale evidence is unavailable', async () => {
    const text = 'class A { run(){ read() } }'
    await open(text, 'run()')
    for (const before of [text + text, 'class A { run(){} run(){} }', 'class A { static run(){} }',
      'class A { run(){', text + ' function bad(', text + ' '.repeat(256000),
      text.replace('read()', 'call();'.repeat(33)), text.replace('read()', 'return "' + 'x'.repeat(110) + '"')]) {
      assert.equal(await compare(before), null)
    }
    assert.deepEqual(await page.evaluate(text => {
      const block = contexts.at(-1)
      return [
        compareBlock(text, text.replace('class A', 'class B')),
        compareBlock(text, text.replace('read()', 'edit()')),
        compareBlock(text, text, block, 'notes.txt'),
        ...[{ partial: true }, { facts: [] }, { line: 2 }, { signature: 'wrong' }, { sourceRanges: [] }]
          .map(patch => compareBlock(text, text, { ...block, ...patch })),
      ]
    }, text), Array(8).fill(null))
    for (const duplicate of [text + text, 'class A { run(){} run(){} }']) {
      await open(duplicate, 'run()')
      assert.equal(await compare(text), null)
    }
    await open('list.map(x => read(x))', 'read(x)')
    assert.equal(await compare('list.map(x => old(x))'), null)
  })
}
