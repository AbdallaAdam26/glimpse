import assert from 'node:assert/strict'

export async function contextChecks(t, page, mount) {
  const open = (source, path, level = 4) => mount(source, path, 1, false, level, true)
  const current = () => page.evaluate(() => contexts.at(-1))
  const jump = (line, requestId = line) => page.evaluate(request => window.jump(request), { line, requestId })
  const selectLine = line => page.evaluate(n => {
    const pos = view.state.doc.line(n).from
    select([[pos, pos]])
  }, line)

  await t.test('Definition targets exact same-line declarations and Back restores the calling caret', async () => {
    for (const declaration of [
      'const first = () => 1, helper = () => 2;',
      'function first() { return "🌿" } function helper() { return 2 }',
    ]) {
      const text = ['function run() { return helper() }', '// 🌿', declaration].join('\r\n')
      await open(text, declaration.startsWith('const') ? 'arrows.ts' : 'functions.js', 2)
      const call = (await current()).facts.find(f => f.kind === 'call')
      const offset = text.replaceAll('\r\n', '\n').lastIndexOf('helper')
      assert.equal(call.targetLine, 3)
      assert.equal(call.targetOffset, offset)
      const go = (offset, requestId) => page.evaluate(request => window.jump(request), { line: 3, offset, requestId })
      await go(offset, 1)
      assert.equal(await page.evaluate(() => view.state.selection.main.head), offset)
      assert.equal((await current()).name, 'helper')
      await page.evaluate(() => jump(undefined, false, { action: 'back', requestId: 1 }))
      assert.equal(await page.evaluate(() => view.state.selection.main.head), 0)
      assert.equal((await current()).name, 'run')
      await go(1, 2)
      assert.equal((await current()).name, 'run')
      await jump(3, 3)
      assert.equal((await current()).name, 'first')
    }
  })

  await t.test('context uses the whole folded function and real source lines, skipping nested bodies', async () => {
    const source = [
      'import { load as get } from "./store"', 'import { unused } from "./unused"',
      '/** Read 🌿 data. */', 'export async function read(id: string) {',
      '  if (!id) return null', '  const item = await get(id)',
      '  function nested() { return unused() }', '  const later = () => skip()',
      '  if (!item) throw new Error("missing")', '  return finish(item)', '}',
      '', 'const finish = (x: string) => x.trim()',
    ].join('\r\n')
    await open(source, 'folded.ts', 2)
    assert.equal(await current(), null)
    await jump(4)
    assert.equal(await page.evaluate(() => foldCount()), 3)
    const block = await current()
    assert.deepEqual(block, {
      name: 'read', kind: 'function', line: 4, endLine: 11, revision: 0,
      signature: 'export async function read(id: string)', documentation: 'Read 🌿 data.', partial: false,
      rangesPartial: false,
      sourceRanges: [
        { kind: 'block', label: 'read', from: 93, to: 318, line: 4, endLine: 11 },
        { kind: 'documentation', label: 'read', from: 72, to: 92, line: 3, endLine: 3 },
        { kind: 'import', label: 'get', from: 0, to: 37, line: 1, endLine: 1 },
        { kind: 'definition', label: 'finish', from: 320, to: 358, line: 13, endLine: 13 },
      ],
      imports: [{ specifier: './store', imported: 'load', local: 'get', line: 1 }],
      insights: [
        { kind: 'behavior', line: 5, text: 'Returns null when id is falsy.' },
        { kind: 'strength', line: 5, text: 'The early return skips the call to get.' },
      ],
      facts: [
        { kind: 'import', label: 'import { load as get } from "./store"', line: 1 },
        { kind: 'guard', label: 'if (!id)', line: 5 },
        { kind: 'return', label: 'return null', line: 5 },
        { kind: 'await', label: 'await get(id)', line: 6 },
        { kind: 'call', label: 'get', line: 6 },
        { kind: 'guard', label: 'if (!item)', line: 9 },
        { kind: 'throw', label: 'throw new Error("missing")', line: 9 },
        { kind: 'return', label: 'return finish(item)', line: 10 },
        { kind: 'call', label: 'finish', line: 10, targetLine: 13, targetOffset: 326 },
      ],
    })
    await selectLine(7)
    assert.equal((await current()).name, 'nested')
    assert.deepEqual((await current()).facts.map(f => f.kind), ['import', 'return', 'call'])
    await selectLine(8)
    assert.equal((await current()).name, 'later')
    await jump(10)
    assert.deepEqual(await current(), block)
    await jump(13)
    assert.equal((await current()).name, 'finish')
    assert.deepEqual((await current()).facts, [{ kind: 'call', label: 'x.trim', line: 13 }])
    await jump(12)
    assert.equal(await current(), null)
  })

  await t.test('calls avoid duplicate, shadowed, reassigned, and member targets', async () => {
    await open([
      'function helper() {}', 'function dupe() {}', 'function dupe() {}',
      'function good() { return helper() + dupe() + api.helper() }',
      'function shadow(helper) { return helper() }',
      'function local() { const { other: helper } = env; return helper() }',
      'function inner() { function helper(){} return helper() }',
      'function caught() { try {} catch (helper) { helper() } }',
      'function swapped() {}', 'swapped = external', 'function call() { swapped() }',
    ].join('\n'), 'links.js')
    await jump(4)
    const calls = (await current()).facts.filter(f => f.kind === 'call')
    assert.deepEqual(calls.map(f => [f.label, f.targetLine]), [
      ['helper', 1], ['dupe', undefined], ['api.helper', undefined],
    ])
    for (const line of [5, 6, 7, 8, 11]) {
      await jump(line)
      const fact = (await current()).facts.find(f => f.kind === 'call')
      assert.ok(fact && !('targetLine' in fact), 'line ' + line)
    }
  })

  await t.test('default arguments are included and callback internals stay in their own context', async () => {
    await open('function list(xs = source()) { return xs.map(x => inside(x)) }', 'callback.js')
    const block = await current()
    assert.deepEqual(block.facts.map(f => f.kind), ['call', 'return', 'call'])
    assert.equal(block.facts[0].label, 'source')
    assert.equal(block.facts[2].label, 'xs.map')
    assert.ok(block.facts.every(f => !f.label.includes('inside')))
    await page.evaluate(() => {
      const index = view.state.doc.toString().indexOf('inside')
      select([[index, index]])
    })
    assert.equal((await current()).signature, 'x =>')
    assert.deepEqual((await current()).facts, [{ kind: 'call', label: 'inside', line: 1 }])
  })

  await t.test('JSX and TSX methods, expression arrows, dynamic imports and source comments', async () => {
    await open('class C {\n  // Render it.\n  render() { return <X id={read()}/> }\n  load = async () => await import("./a")\n}', 'cmp.tsx')
    await jump(3)
    const method = await current()
    assert.equal(method.name, 'render')
    assert.equal(method.kind, 'method')
    assert.equal(method.documentation, 'Render it.')
    assert.equal(method.facts.at(-1).label, 'read')
    await jump(4)
    assert.equal((await current()).name, 'load')
    assert.deepEqual((await current()).facts.map(f => f.kind), ['await', 'import'])
    await open('export const Card = () => <b>{format()}</b>', 'card.jsx')
    assert.equal((await current()).signature, 'export const Card = () =>')
    assert.deepEqual((await current()).facts, [{ kind: 'call', line: 1, label: 'format' }])
    await open('export default () => <Card />', 'default.jsx')
    assert.equal((await current()).signature, 'export default () =>')
    assert.equal((await current()).name, 'default')
  })

  await t.test('rapid edits, toggles, malformed code and undo never reuse old facts', async () => {
    await open('function first() { return original() }', 'live.js')
    const replace = source => page.evaluate(text => view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: 0 },
    }), source)
    await replace('function broken() { return old(')
    assert.equal(await current(), null)
    await replace('function incomplete() { let = ; return partial() }')
    assert.equal((await current()).partial, true)
    await replace('function last() { return latest() }')
    assert.equal((await current()).revision, 3)
    assert.equal((await current()).facts.at(-1).label, 'latest')
    await mount('ignored', 'live.js')
    await replace('function now() { return changed() }')
    assert.equal(await current(), undefined)
    await open('ignored', 'live.js')
    assert.equal((await current()).revision, 4)
    assert.equal((await current()).name, 'now')
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    assert.equal((await current()).revision, 5)
    const restored = await page.evaluate(() => view.state.doc.toString())
    const block = await current()
    assert.notEqual(block.name, 'now')
    assert.equal(restored, block.signature + ' { return ' + block.facts.at(-1).label + '() }')
    await open('function fake() {}', 'unsupported.txt')
    assert.equal(await current(), null)
  })

  await t.test('output is bounded and stale background parses are cancelled', async () => {
    await open('function many(){\n' + '  read();\n'.repeat(90) + '}', 'bounded.js')
    assert.equal((await current()).partial, true)
    assert.equal((await current()).facts.length, 32)
    assert.equal((await current()).endLine, 92)
    await open('function before(){}\n' + 'void 0;\n'.repeat(16000) + 'function tail(){ done() }', 'long-context.js')
    await jump(16002)
    await page.waitForFunction(() => contexts.at(-1)?.name === 'tail')
    assert.equal((await current()).facts[0].label, 'done')
    await page.evaluate(() => {
      const replace = text => view.dispatch({
        changes: { from: 0, to: view.state.doc.length, insert: text }, selection: { anchor: 0 },
      })
      replace('function pending(){}\n' + 'void 1;\n'.repeat(16000))
      replace('function updated(){ current() }')
    })
    assert.equal((await current()).revision, 2)
    assert.equal((await current()).name, 'updated')
    await open('function stale(){}\n' + 'void 0;\n'.repeat(16000), 'stale.js')
    await open('function fresh(){}', 'fresh.js')
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.equal((await current()).name, 'fresh')
  })
}
