import assert from 'node:assert/strict'
import { changedInsightChecks } from './changedInsightChecks.mjs'
import { readFile } from 'node:fs/promises'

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

  await changedInsightChecks(t, page, { open, compare })

  await t.test('Since last save compares folded session summaries and exact return facts after a live edit', async () => {
    const saved = await readFile(new URL('../../../../tests/fixtures/reader/session.ts', import.meta.url), 'utf8')
    await open(saved, 'function validateSession', 'session.ts')
    const [stale, changes] = await page.evaluate(saved => {
      jump(undefined, false, { action: 'source', requestId: 1 })
      const row = view.state.doc.line(12)
      const at = row.from + row.text.indexOf('>') + 1
      view.dispatch({ changes: { from: at, insert: '=' } })
      jump(undefined, false, { action: 'summary', requestId: 2 })
      const text = view.state.doc.toString()
      return [compareBlock(saved, text), compareBlock(saved, text, contexts.at(-1))]
    }, saved)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.equal(await page.evaluate(() => view.state.doc.toString()), saved.replace('expiry > now', 'expiry >= now'))
    assert.equal(stale, null)
    assert.deepEqual(changes, {
      added: [{ kind: 'return', label: 'return expiry >= now', line: 12 }],
      removed: [{ kind: 'return', label: 'return expiry > now', line: 12 }],
      summaries: {
        saved: { text: 'Returns true only if session has a numeric expiresAt and expiry > now.', line: 8 },
        current: { text: 'Returns true only if session has a numeric expiresAt and expiry >= now.', line: 8 },
      },
    })
  })

  await t.test('Since last save uses separate summary lines and omits identical or missing sentences', async () => {
    const text = '\nclass Reader:\n    def read(self):\n        return fresh'
    await open(text, 'def read', 'reader.py')
    const saved = 'class Reader:\r\n    def read(self):\r\n        return prior'
    assert.deepEqual(await compare(saved), {
      added: [{ kind: 'return', label: 'return fresh', line: 4 }],
      removed: [{ kind: 'return', label: 'return prior', line: 3 }],
      summaries: {
        saved: { text: 'Returns prior.', line: 3 },
        current: { text: 'Returns fresh.', line: 4 },
      },
    })
    assert.deepEqual(await compare(saved.replace('prior', 'fresh')), { added: [], removed: [] })
    const simple = 'function read() { return value }'
    const complex = 'function read() { log(); return value }'
    await open(simple, 'read()', 'read.js')
    assert.deepEqual(await compare(complex), { added: [], removed: [call('log', 1)] })
    await open(complex, 'read()', 'read.js')
    assert.deepEqual(await compare(simple), { added: [call('log', 1)], removed: [] })
  })

  await t.test('Rust tail summaries can change even with no added or removed facts', async () => {
    const current = 'fn ready() -> bool {\n    true\n}'
    await open(current, 'fn ready', 'lib.rs')
    assert.deepEqual(await compare('fn ready() -> bool { false }'), {
      added: [], removed: [],
      summaries: {
        saved: { text: 'Returns false.', line: 1 },
        current: { text: 'Returns true.', line: 2 },
      },
    })
  })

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
      assert.deepEqual(await compare(before), {
        added: [call('after', 1)], removed: [call('before', 1)],
        ...(path !== 'two.tsx' && { summaries: {
          saved: { text: 'Calls before.', line: 1 }, current: { text: 'Calls after.', line: 1 },
        } }),
      })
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
    assert.deepEqual(result, [null, null, {
      added: [call('read', 1)], removed: [call('prior', 1)],
      summaries: { saved: { text: 'Calls prior.', line: 1 }, current: { text: 'Calls read.', line: 1 } },
    }])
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
