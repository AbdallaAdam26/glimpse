import assert from 'node:assert/strict'
import { pythonMatchChecks } from './pythonMatchChecks.mjs'
import { pythonMethodChainChecks } from './pythonMethodChainChecks.mjs'
import { pythonTryChecks } from './pythonTryChecks.mjs'
import { pythonConditionalChecks } from './pythonConditionalChecks.mjs'

export async function pythonFlowChecks(t, page, mount, click) {
  let key = 930
  const open = (text, path = 'flow.py', level = 4) => mount(text, path, key++, false, level, true)
  const current = () => page.evaluate(() => contexts.at(-1))
  const at = line => page.evaluate(n => {
    const pos = view.state.doc.line(n).from
    select([[pos, pos]])
    return contexts.at(-1)
  }, line)

  await pythonMethodChainChecks(t, page, { open, current, click })
  await pythonTryChecks(t, page, { open, current, click })
  await pythonConditionalChecks(t, page, { open, current, at, click })
  await pythonMatchChecks(t, page, { open, current, at, click })

  await t.test('Python Flow maps four guards including elif and preserves original raise lines', async () => {
    await open([
      'class Reader:', '    @classmethod', '    def read(cls, clé):', '        """Read 🌿."""',
      '        if not clé: return', '        if invalid(clé):', '            raise Missing(clé)',
      '        elif clé == "🌿": return 1  # inline', '        # last guard',
      '        elif ready(clé):', '            return load(clé)', '        else: raise Unknown',
    ].join('\r\n'), 'read.py', 2)
    const block = await at(2)
    assert.deepEqual(block.branchFlow, {
      guards: [
        { condition: 'not clé', line: 5, exit: { kind: 'return', label: 'return', line: 5 } },
        { condition: 'invalid(clé)', line: 6, exit: { kind: 'throw', label: 'raise Missing(clé)', line: 7 } },
        { condition: 'clé == "🌿"', line: 8, exit: { kind: 'return', label: 'return 1', line: 8 } },
        { condition: 'ready(clé)', line: 10, exit: { kind: 'return', label: 'return load(clé)', line: 11 } },
      ],
      fallback: { kind: 'throw', label: 'raise Unknown', line: 12 },
    })
    assert.deepEqual(block.summary, { text: 'Returns None when clé is falsy.', line: 5 })
    assert.equal(block.insights[0].kind, 'tradeoff')
    assert.equal(block.insights[0].line, 7)
    assert.ok(await page.evaluate(() => foldCount() > 0))
  })

  await t.test('Python guard summaries and strengths use only a proven exit and fallback', async () => {
    await open('def get(x):\n    if x is None:\n        return None\n    else:\n        return cache.get(x)')
    const block = await current()
    assert.deepEqual(block.summary, { text: 'Returns None when x is None and otherwise returns the result of cache.get.', line: 2 })
    assert.deepEqual(block.insights, [
      { kind: 'strength', line: 3, text: 'The early return skips the fallback call to cache.get.' },
    ])
    await open('def test(x):\n    if x: return True\n    elif y: return False\n    return None')
    const chain = await current()
    assert.equal(chain.branchFlow.guards.length, 2)
    assert.equal(chain.branchFlow.fallback.line, 4)
    assert.equal(chain.insights, undefined)
    assert.doesNotMatch(chain.summary.text, /otherwise/)
    await open('def test(x):\n    if x is None: raise Missing(x)\n    return x')
    const raised = await current()
    assert.equal(raised.summary.text, 'Raises Missing(x) when x is None and otherwise returns x.')
    assert.deepEqual(raised.insights.map(({ kind, line }) => [kind, line]), [['tradeoff', 2]])
  })

  await t.test('Python Flow excludes malformed, incomplete, complex and stub bodies', async () => {
    const valid = 'def f(x):\n    if x: return 1\n    return 2'
    await open(valid, 'not_runtime.PYI')
    assert.equal((await current()).branchFlow, undefined)
    assert.equal((await current()).summary, undefined)
    for (const body of [
      'if x: return 1', 'if x: return 1\nelif y: return 2', 'if x: return 1\nelse: pass',
      'if x: return 1\nelse: return 2\nreturn 3', 'if x: return 1\nlog()\nreturn 2',
      'if x: log(); return 1\nreturn 2', 'if x:\n    if y: return 1\nreturn 2',
      'if x: return 1\nelse:\n    if y: return 2\n    return 3',
      'if x: raise\nreturn 2', 'if x: raise Bad from e\nreturn 2',
      'if x: return 1 if y else 0\nreturn 2', 'if x: return lambda: 1\nreturn 2',
      'if (x := read()): return 1\nreturn 2', 'if x: return (yield x)\nreturn 2',
      'if (\n    x\n): return 1\nreturn 2', 'if \\' + '\n    x: return 1\nreturn 2',
      'if x: return ...\nreturn 2', 'if x: return 1\nreturn [x for x in xs]',
      'if x: return 1\n'.repeat(5) + 'return 2', 'if x: return 1\nreturn ' + 'x'.repeat(105),
      'if x: return 1\nreturn (', 'if : return 1\nreturn 2', 'if x:\nreturn 1\nreturn 2',
    ]) {
      await open('def f(x):\n    ' + body.replaceAll('\n', '\n    '))
      const block = await current()
      assert.equal(block?.branchFlow, undefined, body)
      assert.equal(block?.summary, undefined, body)
      assert.equal(block?.insights, undefined, body)
    }
    await open(valid + '\ndef broken(')
    assert.equal((await current())?.branchFlow, undefined)
  })

  await t.test('Python nested scopes own their Flow and edits invalidate it through undo and redo', async () => {
    await open('def outer(x):\n    def inner(y):\n        if y: return 1\n        return 2\n    return inner(x)')
    assert.equal((await current()).branchFlow, undefined)
    const inner = await at(3)
    assert.equal(inner.branchFlow.guards[0].condition, 'y')
    assert.equal((await at(5)).branchFlow, undefined)
    await at(2)
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.line(3).from, insert: '        log()\n' } }))
    assert.equal((await current()).branchFlow, undefined)
    assert.equal((await current()).summary, undefined)
    await click('Undo')
    assert.deepEqual((await current()).branchFlow, inner.branchFlow)
    await click('Redo')
    assert.equal((await current()).branchFlow, undefined)
  })
}
