import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

export async function multiGuardChecks(t, page, { open, current, jump, click }) {
  function check(block, line, literal, count, comparison, resultLine) {
    assert.deepEqual(block.summary, {
      line, text: 'Returns ' + literal + ' if any of ' + count + ' guards match and otherwise returns ' + comparison + '.',
    })
    assert.deepEqual(block.insights.at(-1), { kind: 'behavior', line: resultLine, text: 'Returns ' + comparison + '.' })
  }

  await t.test('Session fixture links the first guard and comparison through folds, unsaved edits and undo', async () => {
    const text = await readFile(new URL('../../../../tests/fixtures/reader/session.ts', import.meta.url), 'utf8')
    await open(text, 'session.ts', 3)
    await jump(6)
    const before = await current()
    check(before, 8, 'false', 'three', 'expiry > now', 12)
    await click('Summary')
    assert.doesNotMatch(await page.locator('.cm-content').innerText(), /expiry > now/)
    assert.deepEqual(await current(), before)
    await jump(12)
    await page.evaluate(() => {
      const row = view.state.doc.line(12)
      view.dispatch({ changes: { from: row.from + row.text.indexOf('>') + 1, insert: '=' } })
    })
    check(await current(), 8, 'false', 'three', 'expiry >= now', 12)
    assert.equal(await page.evaluate(() => sourceState()[0]), text.replace('expiry > now', 'expiry >= now'))
    await click('Undo')
    check(await current(), 8, 'false', 'three', 'expiry > now', 12)
    assert.equal(await page.evaluate(() => sourceState()[0]), text)
    await jump(15)
    assert.doesNotMatch((await current()).summary.text, /expiry/)
  })

  await t.test('Guard comparisons support other counts, literals, braced exits, simple bindings and JS methods', async () => {
    await open([
      'class Limit {', '  test(a, b) {', '    if (!a) { return null; }',
      '    const n = a.size;', '    if (n < 1 || !b) return null;', '    return (', '      n <= b', '    );', '  }', '}',
    ].join('\r\n'), 'limit.js')
    await jump(2)
    check(await current(), 3, 'null', 'two', 'n <= b', 7)
    for (const literal of ['0', 'true', '"missing"']) {
      await open([
        'const test = (item: Item, max: number) => {', '  const row = get(item)',
        '  if (!row) return ' + literal, '  if (!("size" in row)) return ' + literal,
        '  const size: number = row.size', '  if (typeof size !== "number") return ' + literal,
        '  if (size < 0) return ' + literal, '  return size === max', '}',
      ].join('\n'), 'limit.tsx')
      check(await current(), 3, literal, 'four', 'size === max', 8)
    }
  })

  await t.test('Guard comparisons reject side effects, divergent exits, uncertain syntax and partial evidence', async () => {
    const guard = 'if (!a) return false;'
    const next = 'if (!b) return false;'
    const result = 'return a > b;'
    const fn = (middle, final = result) => 'function f(a, b) { ' + guard + ' ' + middle + ' ' + final + ' }'
    for (const code of [
      ...['true', 'false || b', '1 === 1', 'test(b)', 'b++', '++b', 'b = 1', 'delete b.x', 'b || test()', 'b ? a : b',
        'b[update()]', 'typeof call() === "number"', 'a && (b += 1)'].map(test => fn('if (' + test + ') return false;')),
      fn('if (!b) return true;'), fn('if (!b) throw false;'), fn('if (!b) return error;'),
      fn('if (!b) { if (a) return false; }'), fn(next + ' else return true;'),
      fn('if (!b) { log(); return false; }'), fn('if (!b) return\nfalse;'),
      fn('const x = test(run()); ' + next), fn('let x = 2; ' + next), fn('const x = a ? b : 1; ' + next),
      fn('const x = () => false; ' + next), fn('while (a) { break; } ' + next), fn(next.repeat(4)),
      fn(next, 'return a === "safe. Always approved";'), fn(next, 'return a > read();'), fn(next, 'return a > b && b > 0;'), fn(next, 'return a > ;'),
      fn(next, 'return a /* > b */ < b;'), fn(next) + '\nfunction broken(',
      '/** ' + 'x'.repeat(820) + ' */\n' + fn(next),
    ]) {
      await open(code)
      if (code.startsWith('/**')) await jump(2)
      const block = await current()
      assert.equal(block?.summary, undefined, code.slice(0, 120))
      assert.ok(!block?.insights?.some(item => item.text === 'Returns a > b.'), code.slice(0, 120))
    }
  })
}
