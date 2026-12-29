import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

export async function singleGuardChecks(t, page, { open, current, jump, click }) {
  await t.test('Folded readCache Flow retains the binding, exact return and JSON.parse warning', async () => {
    const text = await readFile(new URL('../../../../tests/fixtures/reader/session.ts', import.meta.url), 'utf8')
    await open(text, 'session.ts', 2)
    await jump(15)
    const block = await current()
    assert.deepEqual(block.summary, {
      text: 'Returns null when entry === undefined and otherwise returns the result of JSON.parse.', line: 17,
    })
    assert.deepEqual(block.insights.filter(i => i.kind === 'tradeoff'), [
      { kind: 'tradeoff', line: 18, text: 'Malformed input can make JSON.parse throw a SyntaxError.' },
    ])
    assert.ok(await page.evaluate(() => foldOffsets().some(([a, b]) => a < view.state.doc.line(17).from && b > view.state.doc.line(17).to)))
    assert.deepEqual(block.branchFlow, {
      guards: [{
        before: [{ label: 'const entry = cache.get(key)', line: 16 }],
        condition: 'entry === undefined', line: 17, exit: { kind: 'return', label: 'return null', line: 17 },
      }],
      fallback: { kind: 'return', label: 'return JSON.parse(entry)', line: 18 },
    })
    await jump(18)
    await page.evaluate(() => {
      const row = view.state.doc.line(18)
      const from = row.from + row.text.indexOf('(entry)')
      view.dispatch({ changes: { from, insert: '?.' } })
    })
    assert.equal((await current()).branchFlow, undefined)
    await click('Undo')
    assert.deepEqual((await current()).branchFlow, block.branchFlow)
  })

  await t.test('Single guard Flow keeps JS arrow source, typed declarations and braced literal exits', async () => {
    for (const [path, declaration] of [['pick.js', 'const x = get(id);'], ['pick.ts', 'const x: Item = get(id);']]) {
      await open(['const pick = id => {', declaration, 'if (!x) {', '  return false;', '}', 'return use(x);', '}'].join('\r\n'), path)
      assert.deepEqual((await current()).branchFlow, {
        guards: [{ before: [{ label: declaration, line: 2 }], condition: '!x', line: 3,
          exit: { kind: 'return', label: 'return false;', line: 4 } }],
        fallback: { kind: 'return', label: 'return use(x);', line: 6 },
      })
    }
  })

  await t.test('Single guard Flow rejects ambiguous bindings, hidden work, partial and indirect returns', async () => {
    const setup = 'const x = get(id);'
    const guard = 'if (!x) return null;'
    const end = 'return use(x);'
    for (const body of [
      ...['let x = get(id);', 'const x = get(id), y = x;', 'const x = get(get(id));', 'const x = get(,id);',
        'const x = get?.(id);', 'const x =\nget(id);', 'const x = id; const y = x;', 'const id = get(x);',
        'const x = get(id); log(x);'].map(start => start + guard + end),
      ...['if (check(x)) return null;', 'if (x++) return null;', 'if (!x) { log(); return null; }',
        'if (!x) throw err;', 'if (!x) return fallback;', 'if (!x) return null; else return use(x);',
        'if (!x) return null; log();', 'if (!x) return null; if (!id) return null;'].map(test => setup + test + end),
      ...['return x;', 'return use?.(x);', 'return map[key](x);', 'return use(load(x));', 'return use(,x);',
        'return use(x, ...args);', 'return use(x)();', 'return use(x) || other();', 'return use(x); log();',
        'return use(x', 'return\nuse(x);'].map(result => setup + guard + result),
    ]) {
      await open('function pick(id) { ' + body + ' }')
      assert.equal((await current())?.branchFlow, undefined, body)
    }
    await open('/** ' + 'x'.repeat(820) + ' */\nfunction pick(id) { ' + setup + guard + end + ' }')
    await jump(2)
    assert.ok((await current()).partial)
    assert.equal((await current()).branchFlow, undefined)
  })
}
