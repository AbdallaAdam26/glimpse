import assert from 'node:assert/strict'

export async function digestCallChecks(t, page, { open, key }) {
  await t.test('Digest uses exact folded TS callee offsets and groups only repeats on the same line', async () => {
    const rows = ['function run() {', '  const label = "🌱 work"; work<number>(1); work(2); log();',
      '  return work(3)', '}', 'function work<T>(x: T) { return x }', 'function log() {}']
    const text = rows.join('\n')
    const digest = await open(rows.join('\r\n'), 'calls.ts', 2)
    assert.deepEqual(digest.items[0].calls, [
      { name: 'work', line: 2, offset: text.indexOf('work<number>'), targetLine: 5, targetOffset: text.indexOf('work<T>') },
      { name: 'log', line: 2, offset: text.indexOf('log()'), targetLine: 6, targetOffset: text.lastIndexOf('log') },
      { name: 'work', line: 3, offset: text.indexOf('work(3)'), targetLine: 5, targetOffset: text.indexOf('work<T>') },
    ])
    assert.equal(digest.partial, false)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => sourceState()), [rows.join('\r\n'), 0, 0])
  })

  await t.test('Digest keeps calls with their own JS functions and drops changed bindings until undo', async () => {
    const text = 'function run() { send(() => work()); const child = () => work(); } function work() {}'
    const digest = await open(text, 'calls.js')
    assert.deepEqual(digest.items.map(i => i.calls), [undefined, [
      { name: 'work', line: 1, offset: text.indexOf('work();'), targetLine: 1, targetOffset: text.lastIndexOf('work') },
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
        { name: 'café', line: 3, offset: text.lastIndexOf('café'), targetLine: 1, targetOffset: text.indexOf('café') },
      ])
    }
  })

  await t.test('Digest targets the bound identifier among adjacent declarations and skips indirect aliases', async () => {
    const text = 'const tag = "🌱"; function first() {} const send = () => 1; const alias = send; function run() { alias(); send(); first() }'
    const digest = await open(text)
    assert.deepEqual(digest.items.at(-1).calls, [
      { name: 'send', line: 1, offset: text.lastIndexOf('send'), targetLine: 1, targetOffset: text.indexOf('send') },
      { name: 'first', line: 1, offset: text.lastIndexOf('first'), targetLine: 1, targetOffset: text.indexOf('first') },
    ])
    const head = await page.evaluate(call => {
      jump({ line: call.targetLine, offset: call.targetOffset, requestId: 41502 })
      return view.state.selection.main.head
    }, digest.items.at(-1).calls[0])
    assert.equal(head, text.indexOf('send'))
  })

  await t.test('Digest omits an identifier offset outside the verified declaration line', async () => {
    const text = 'fn\nwork() {}\nfn run() { work(); }'
    const digest = await open(text, 'split.rs')
    assert.deepEqual(digest.items[1].calls, [
      { name: 'work', line: 3, offset: text.lastIndexOf('work'), targetLine: 1 },
    ])
  })

  await t.test('Digest preserves raw Rust bindings and keeps Python and Rust target offsets out of facts', async () => {
    for (const [path, declaration, caller, identifier] of [
      ['app.rs', 'fn r#work() {}', 'fn run() { work(); }', 'r#work'],
      ['app.py', 'def work(): return 1', 'def run(): return work()', 'work'],
    ]) {
      const text = ['', '', declaration, caller].join('\n')
      const digest = await open(text.replaceAll('\n', '\r\n'), path)
      const [call] = digest.items[1].calls
      assert.equal(call.targetOffset, text.indexOf(identifier))
      assert.equal(call.targetLine, 3)
      const fact = await page.evaluate(() => {
        jump({ line: 4, requestId: 41503 })
        return contexts.at(-1)?.facts.find(f => f.kind === 'call')
      })
      assert.deepEqual(fact, { kind: 'call', label: 'work', line: 4, targetLine: 3 })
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
