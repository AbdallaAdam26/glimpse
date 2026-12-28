import assert from 'node:assert/strict'

export async function pythonTryChecks(t, page, { open, current, click }) {
  await t.test('Python summaries cite the folded try return and name the specific exception handler', async () => {
    const source = ['def decode(raw):', '    """Decode a number."""', '    try:', '        return int(raw)',
      '    except ValueError:', '        return None'].join('\r\n')
    await open(source, 'decode.py', 2)
    const block = await current()
    assert.deepEqual(block.summary, { line: 4, text: 'Returns int(raw), or None in the ValueError handler.' })
    assert.deepEqual(block.facts.filter(f => f.kind === 'return').map(f => f.line), [4, 6])
    assert.equal(block.branchFlow, undefined)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 0])
  })

  await t.test('Python inline fallback summaries update with handler, literal and line edits through undo', async () => {
    await open('def read(clé):\n    try: return cache.get(clé)\n    except KeyError: return False')
    const initial = { line: 2, text: 'Returns cache.get(clé), or False in the KeyError handler.' }
    assert.deepEqual((await current()).summary, initial)
    await page.evaluate(() => {
      const doc = view.state.doc
      view.dispatch({ changes: [
        { from: doc.line(2).from, insert: '\n' },
        { from: doc.line(3).from, to: doc.line(3).to, insert: '    except LookupError: return "missing"' },
      ] })
    })
    assert.deepEqual((await current()).summary,
      { line: 3, text: 'Returns cache.get(clé), or "missing" in the LookupError handler.' })
    await click('Undo')
    assert.deepEqual((await current()).summary, initial)
  })

  await t.test('Python fallback summaries skip ambiguous clauses, complex returns, malformed and partial source', async () => {
    const start = 'def read(x):\n    try: return int(x)\n    '
    const simple = 'except ValueError: return 0'
    for (const clause of [
      'except: return None', 'except* ValueError: return None', 'except (TypeError, ValueError): return None',
      'except ValueError as err: return err', 'except select(): return None', 'except ValueError: return retry()',
      'except ValueError: log(); return 0', 'except ValueError return 0', 'finally: return 0',
      simple + '\n    except TypeError: return None', simple + '\n    finally: return 1',
      simple + '\n    else: pass', simple + '\n    finally: close()', simple + '\ndef broken(',
    ]) {
      await open(start + clause)
      assert.equal((await current())?.summary, undefined, clause)
    }
    for (const operation of ['parse(load(x))', 'parse(x) if x else 0', 'await read(x)', 'parse(x); save()',
      'run(lambda: read(x))', 'parse(' + 'x'.repeat(100) + ')']) {
      await open(start.replace('int(x)', operation) + simple)
      assert.equal((await current())?.summary, undefined, operation)
    }
    await open(start + simple, 'read.pyi')
    assert.equal((await current()).summary, undefined)
    await open(start.replace('try:', '#' + 'a'.repeat(4096) + '\n    try:') + simple)
    assert.equal((await current()).summary, undefined)
  })
}
