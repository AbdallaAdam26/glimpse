import assert from 'node:assert/strict'

export async function tryCatchChecks(t, page, { open, summary, current, click }) {
  await t.test('Folded try summaries link the primary return and retain separate fallback evidence', async () => {
    const text = ['function read(input: string) {', '  try {', '    return JSON.parse(input)',
      '  } catch (error) {', '    return null', '  }', '}'].join('\r\n')
    await open(text, 'read.ts', 2)
    assert.deepEqual(await summary(), {
      line: 3, text: 'Returns JSON.parse(input), or null on a synchronous throw.',
    })
    const block = await current()
    assert.deepEqual(block.facts.filter(f => f.kind === 'return').map(f => f.line), [3, 5])
    assert.equal(block.insights.some(i => i.kind === 'tradeoff'), false)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 0])
    await open('function f(x) { try { return read() } catch { return 0 } }', 'read.js')
    assert.deepEqual(await summary(), { line: 1, text: 'Returns read(), or 0 on a synchronous throw.' })
  })

  await t.test('Only an awaited call describes rejected results through edits and undo', async () => {
    await open('const read = async id => {\n  try { return api.get(id) } catch { return false }\n}', 'read.js')
    const plain = { line: 2, text: 'Returns api.get(id), or false on a synchronous throw.' }
    assert.deepEqual(await summary(), plain)
    await page.evaluate(() => {
      const from = view.state.doc.toString().indexOf('api.get')
      view.dispatch({ changes: [{ from: view.state.doc.line(2).from, insert: '\n' }, { from, insert: 'await ' }] })
    })
    assert.deepEqual(await summary(), {
      line: 3, text: 'Returns the awaited result of api.get(id), or false on a throw or rejection.',
    })
    await click('Undo')
    assert.deepEqual(await summary(), plain)
  })

  await t.test('Try summaries omit overrides, ambiguous exits, indirect calls and invalid syntax', async () => {
    for (const body of [
      'try { return read() } catch { return null } finally { return true }',
      'try { return read() } catch { return null } finally { close() }',
      'try { prepare(); return read() } catch { return 0 }',
      'try { return read() } catch ({ message }) { return false }',
      'try { return read() } catch { if (ok) return true }',
      'try { return read() } catch { return recover() }',
      'try { return read() } catch { return fallback }',
      'try { return read(next()) } catch { return 1 }',
      'try { return read?.() } catch { return 1 }',
      'try { return await read() } catch { return 0 }',
      'try { return /*\n*/ read() } catch { return 0 }',
      'try { return read() } catch { return\n false }',
      'try { return read( } catch { return null }',
      'try { return read() } catch { return 0 } return true',
      'try { return read() } catch { return 0 }' + ' '.repeat(4096),
    ]) {
      await open('function readValue() { ' + body + ' }')
      assert.equal(await summary(), undefined, body.slice(0, 90))
    }
  })
}
