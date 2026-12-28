import assert from 'node:assert/strict'

export async function digestCallChecks(t, page, { open, key }) {
  await t.test('Digest uses exact folded TS callee offsets and groups only repeats on the same line', async () => {
    const rows = ['function run() {', '  const label = "🌱 work"; work<number>(1); work(2); log();',
      '  return work(3)', '}', 'function work<T>(x: T) { return x }', 'function log() {}']
    const text = rows.join('\n')
    const digest = await open(rows.join('\r\n'), 'calls.ts', 2)
    assert.deepEqual(digest.items[0].calls, [
      { name: 'work', line: 2, offset: text.indexOf('work<number>'), targetLine: 5 },
      { name: 'log', line: 2, offset: text.indexOf('log()'), targetLine: 6 },
      { name: 'work', line: 3, offset: text.indexOf('work(3)'), targetLine: 5 },
    ])
    assert.equal(digest.partial, false)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => sourceState()), [rows.join('\r\n'), 0, 0])
  })

  await t.test('Digest keeps calls with their own JS functions and drops changed bindings until undo', async () => {
    const text = 'function run() { send(() => work()); const child = () => work(); } function work() {}'
    const digest = await open(text, 'calls.js')
    assert.deepEqual(digest.items.map(i => i.calls), [undefined, [
      { name: 'work', line: 1, offset: text.indexOf('work();'), targetLine: 1 },
    ], undefined])
    await page.evaluate(() => {
      view.focus()
      const from = view.state.doc.toString().lastIndexOf('work')
      view.dispatch({ changes: { from, to: from + 4, insert: 'done' } })
    })
    await page.waitForFunction(() => digests.at(-1)?.items[2]?.name === 'done')
    assert.equal(await page.evaluate(() => digests.at(-1).items[1].calls), undefined)
    await key('ControlOrMeta+z')
    await page.waitForFunction(() => digests.at(-1)?.items[2]?.name === 'work')
    assert.deepEqual(await page.evaluate(() => digests.at(-1)), digest)
  })

  await t.test('Python and Rust digest calls cite direct names on the original source lines', async () => {
    for (const [path, text] of [
      ['app.py', 'def café(): return 1\ndef run():\n    return café()'],
      ['app.rs', 'fn café() -> i32 { 1 }\nfn run() -> i32 {\n    return café();\n}'],
    ]) {
      const digest = await open(text, path)
      assert.deepEqual(digest.items[1].calls, [
        { name: 'café', line: 3, offset: text.lastIndexOf('café'), targetLine: 1 },
      ])
    }
  })

  await t.test('Unresolved, duplicate, shadowed, nested and partial calls do not enter the digest', async () => {
    for (const [path, text] of [
      ['x.js', 'function f() {} function f() {} function g() { f() }'],
      ['x.ts', 'function f() {} function g(f: Fn) { f(); obj.f(); }'],
      ['x.js', 'import { f } from "./f"; function g() { f() }'],
      ['x.py', 'def f(): return 1\ndef g(f): return f()'],
      ['x.py', 'def f(): return 1\ndef g(): return lambda: f()'],
      ['x.rs', 'fn f() {}\nfn g(f: fn()) { f(); }'],
      ['x.rs', 'fn f() {}\nfn g() { let nested = || f(); }'],
      ['x.ts', 'function f() {} function g() { f();' + 'external();'.repeat(33) + '}'],
    ]) {
      const digest = await open(text, path)
      assert.ok(digest.items.length)
      assert.ok(digest.items.every(item => !item.calls), text)
    }
  })

  await t.test('Line-only evidence stays inside the caller and rejects invalid site and target lines', async () => {
    const text = 'function f() {} function g() { f();\n\n  return f()\n}\nother()'
    const declaration = text.indexOf('function g')
    await open(text)
    const result = await page.evaluate(offset => {
      jump({ line: 1, offset, requestId: 41501 })
      const block = contexts.at(-1)
      const calls = block.facts.filter(f => f.kind === 'call').map(f => ({ ...f }))
      const invalid = [{ ...calls[0], targetLine: 0 }, { ...calls[0], targetLine: 6 },
        ...[0, 1.5, 2, 5].map(line => ({ ...calls[0], line }))]
      const read = facts => digestCalls(view.state.doc, { ...block, facts }, offset)
      return [read(calls), read(invalid)]
    }, declaration)
    assert.deepEqual(result, [
      { partial: false, calls: [
        { name: 'f', line: 1, targetLine: 1, offset: declaration },
        { name: 'f', line: 3, targetLine: 1, offset: text.indexOf('return') },
      ] },
      { partial: true, calls: [] },
    ])
  })

  await t.test('Digest caps distinct local call sites and keeps their source order', async () => {
    const text = 'function f() {}\nfunction g() {\n' + '  f();\n'.repeat(14) + '}'
    const digest = await open(text)
    assert.equal(digest.partial, true)
    assert.deepEqual(digest.items[1].calls.map(c => c.line), Array.from({ length: 12 }, (_, i) => i + 3))
  })
}
