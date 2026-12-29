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
    assert.deepEqual(before.summary, {
      line: 8, text: 'Returns true only if session has a numeric expiresAt and expiry > now.',
    })
    assert.deepEqual(before.insights.filter(row => row.kind === 'behavior'), [
      { kind: 'behavior', line: 7, text: 'Calls readCache.' },
      { kind: 'behavior', line: 8, text: 'Returns false if session is falsy or its type is not object.' },
      { kind: 'behavior', line: 9, text: 'Returns false if session lacks the expiresAt property.' },
      { kind: 'behavior', line: 11, text: 'Returns false if expiry is not a number.' },
      { kind: 'behavior', line: 12, text: 'Returns expiry > now.' },
    ])
    assert.deepEqual(before.branchFlow, {
      guards: [
        { before: [{ label: 'const session = readCache(cache, key)', line: 7 }],
          condition: '!session || typeof session !== "object"', line: 8,
          exit: { kind: 'return', label: 'return false', line: 8 } },
        { condition: '!("expiresAt" in session)', line: 9, exit: { kind: 'return', label: 'return false', line: 9 } },
        { before: [{ label: 'const expiry = session.expiresAt', line: 10 }],
          condition: 'typeof expiry !== "number"', line: 11, exit: { kind: 'return', label: 'return false', line: 11 } },
      ],
      fallback: { kind: 'return', label: 'return expiry > now', line: 12 },
    })
    await click('Summary')
    assert.doesNotMatch(await page.locator('.cm-content').innerText(), /expiry > now/)
    assert.deepEqual(await current(), before)
    await jump(12)
    await page.evaluate(() => {
      const row = view.state.doc.line(12)
      view.dispatch({ changes: { from: row.from + row.text.indexOf('>') + 1, insert: '=' } })
    })
    const edited = await current()
    assert.deepEqual(edited.summary, {
      line: 8, text: 'Returns true only if session has a numeric expiresAt and expiry >= now.',
    })
    assert.deepEqual(edited.insights.at(-1), { kind: 'behavior', line: 12, text: 'Returns expiry >= now.' })
    assert.equal(edited.branchFlow.fallback.label, 'return expiry >= now')
    assert.equal(await page.evaluate(() => sourceState()[0]), text.replace('expiry > now', 'expiry >= now'))
    await click('Undo')
    assert.deepEqual((await current()).branchFlow, before.branchFlow)
    assert.deepEqual((await current()).summary, before.summary)
    assert.deepEqual((await current()).insights, before.insights)
    assert.equal(await page.evaluate(() => sourceState()[0]), text)
    await page.evaluate(() => {
      const row = view.state.doc.line(10)
      view.dispatch({ changes: { from: row.to, insert: '; log()' } })
    })
    assert.equal((await current()).branchFlow, undefined)
    await click('Undo')
    assert.deepEqual((await current()).branchFlow, before.branchFlow)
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
    assert.equal((await current()).branchFlow, undefined)
    for (const literal of ['0', 'true', '"missing"']) {
      await open([
        'const test = (item: Item, max: number) => {', '  const row = get(item)',
        '  if (!row) return ' + literal, '  if (!("size" in row)) return ' + literal,
        '  const size: number = row.size', '  if (typeof size !== "number") return ' + literal,
        '  if (size < 0) return ' + literal, '  return size === max', '}',
      ].join('\n'), 'limit.tsx')
      const block = await current()
      check(block, 3, literal, 'four', 'size === max', 8)
      assert.deepEqual(block.insights.slice(-3, -1), [
        { kind: 'behavior', line: 4, text: 'Returns ' + literal + ' if row lacks the size property.' },
        { kind: 'behavior', line: 6, text: 'Returns ' + literal + ' if size is not a number.' },
      ])
    }
  })

  await t.test('Guard behavior follows edited JS tests, preserving first citations and comparison order', async () => {
    await open([
      'function allowed(record, flag) {', "  if (!('active' in record)) { return null }",
      '  if (!("active" in record)) return null', "  if (typeof flag !== 'boolean') return null",
      '  return flag === true', '}',
    ].join('\r\n'), 'filter.js')
    const before = await current()
    assert.deepEqual(before.insights, [
      { kind: 'behavior', line: 2, text: 'Returns null if record lacks the active property.' },
      { kind: 'behavior', line: 4, text: 'Returns null if flag is not a boolean.' },
      { kind: 'behavior', line: 5, text: 'Returns flag === true.' },
    ])
    for (const type of ['string', 'object']) {
      await page.evaluate(type => {
        const row = view.state.doc.line(4)
        const from = row.from + row.text.indexOf('boolean')
        view.dispatch({ changes: { from, to: from + 7, insert: type } })
      }, type)
      const block = await current()
      assert.deepEqual(block.insights.filter(row => row.line === 4), type === 'string'
        ? [{ kind: 'behavior', line: 4, text: 'Returns null if flag is not a string.' }] : [])
      assert.deepEqual(block.summary, before.summary)
      await click('Undo')
      assert.deepEqual((await current()).insights, before.insights)
    }
  })

  await t.test('Guard behavior requires the same negated identifier and strict object test after edits', async () => {
    const source = condition => [
      'function check(row, other) {', '  if (' + condition + ') { return "skip" }',
      '  if (!("ready" in row)) return "skip"', '  return row === other', '}',
    ].join('\n')
    await open(source("!row || typeof row !== 'object'"), 'check.js')
    const before = await current()
    assert.deepEqual(before.insights[0], {
      kind: 'behavior', line: 2, text: 'Returns "skip" if row is falsy or its type is not object.',
    })
    await page.evaluate(() => {
      const row = view.state.doc.line(2)
      const from = row.from + row.text.lastIndexOf('row')
      view.dispatch({ changes: { from, to: from + 3, insert: 'other' } })
    })
    const edited = await current()
    assert.deepEqual(edited.insights, before.insights.slice(1))
    assert.deepEqual(edited.summary, before.summary)
    await click('Undo')
    assert.deepEqual((await current()).insights, before.insights)
    for (const test of [
      '!row && typeof row !== "object"', '!row || typeof row != "object"', '!row || typeof row === "object"',
      'row || typeof row !== "object"', '!!row || typeof row !== "object"', '!row || typeof row !== "string"',
      '!row || typeof row !== "ob\\x6aect"', '!row || typeof row !== "object" || other',
      '!row.id || typeof row.id !== "object"', '!row || typeof row !== "object" && other',
    ]) {
      await open(source(test))
      assert.ok(!(await current())?.insights?.some(row => row.text.includes('or its type')), test)
    }
  })

  await t.test('Guard behavior skips unsupported predicates, overlong names and incomplete groups', async () => {
    const fn = guards => 'function f(a, b) { ' + guards + ' return a === b; }'
    const guard = test => 'if (' + test + ') return false; '
    const hasExplanation = async () => (await current())?.insights?.some(row => / lacks | is not a /.test(row.text))
    for (const condition of [
      '"id" in a', '!("user-id" in a)', '!("a.b" in a)', '!("\\x69d" in a)', '!(key in a)',
      '!("id" in a || b)', '!("id" in a) && b', '!("id" in a.b)', '!("' + 'x'.repeat(49) + '" in a)',
      'typeof b !== "undefined"', 'typeof b === "number"', 'typeof b != "string"', 'typeof b !== "str\\x69ng"',
      'typeof b !== "boolean" || a', 'typeof a.b !== "string"', 'typeof ' + 'b'.repeat(49) + ' !== "string"',
    ]) {
      await open(fn(guard('!a') + guard(condition)))
      assert.ok(!await hasExplanation(), condition)
    }
    const good = guard('!("id" in a)') + guard('typeof b !== "string"')
    for (const code of [
      fn(good + guard('!b').repeat(3)), fn(good + 'log();'), fn(good) + '\nfunction broken(',
      '/** ' + 'x'.repeat(820) + ' */\n' + fn(good),
    ]) {
      await open(code)
      if (code.startsWith('/**')) await jump(2)
      assert.ok(!await hasExplanation(), code.slice(0, 120))
    }
  })

  await t.test('Guard Flow keeps ordered bindings, braced exits and UTF-16 columns after decoys', async () => {
    const row = '  /* 🌿 const y = x; ' + ' '.repeat(165) + '*/ const x = read(a); const y = x; if (!y) { return 0; }'
    const source = ['function check(a, b) {', row, '  const z: number = y.size;', '  const max = b;',
      '  if (!max) return 0;', '  if (z < 0) return 0;', '  if (max < 0) return 0;', '  return z > max;', '}']
    await open(source.join('\r\n'))
    const { guards, fallback } = (await current()).branchFlow
    assert.deepEqual(guards.map(guard => guard.before), [
      [{ label: 'const x = read(a);', line: 2, column: row.indexOf('const x') },
        { label: 'const y = x;', line: 2, column: row.lastIndexOf('const y') }],
      [{ label: 'const z: number = y.size;', line: 3 }, { label: 'const max = b;', line: 4 }],
      undefined, undefined,
    ])
    assert.equal(guards[0].column, row.indexOf('!y'))
    assert.equal(guards[0].exit.column, row.indexOf('return'))
    assert.deepEqual(fallback, { kind: 'return', label: 'return z > max;', line: 8 })
    await open('function pick(a,b) { if (!a) return false; const n = a.size; if (!n) return false; return n > b }', 'pick.js')
    assert.deepEqual((await current()).branchFlow.guards[1].before, [{ label: 'const n = a.size;', line: 1 }])
  })

  await t.test('Guard Flow omits unsupported bindings without dropping existing summaries', async () => {
    const guards = 'if (!a) return false; if (!b) return false;'
    const result = 'return a > b;'
    for (const body of [
      guards + ' const n = a; ' + result,
      ...['const n =\nread(a);', 'const n = read(a,,b);', 'const n = a; const n = b;', 'const a = b;',
        'const n = "' + 'x'.repeat(92) + '";', 'const r=1;const s=2;const t=3;const u=4;const v=5;']
        .map(binding => binding + guards + result),
    ]) {
      await open('function f(a,b) { ' + body + ' }')
      const block = await current()
      assert.ok(block.summary, body)
      assert.equal(block.branchFlow, undefined, body)
    }
    await open('/** ' + 'x'.repeat(820) + ' */\nfunction f(a,b) { const n=a; ' + guards + result + ' }')
    await jump(2)
    assert.equal((await current()).partial, true)
    assert.equal((await current()).branchFlow, undefined)
    for (const body of [
      'const n=a; if (!a) return false; ' + result,
      'const n=a; if (!a) return false; if (!b) return true; ' + result,
      'const n=a; ' + guards + ' return n;',
      ...['let n=a;', 'const n=a, m=b;', 'const n=read(get());', 'const n=a; log();', 'const n=;']
        .map(binding => binding + guards + result),
    ]) {
      await open('function f(a,b) { ' + body + ' }')
      assert.equal((await current())?.branchFlow, undefined, body)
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
