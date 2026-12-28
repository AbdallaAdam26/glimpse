import assert from 'node:assert/strict'

export async function pythonRangeChecks(t, page, mount) {
  let id = 12900
  const current = () => page.evaluate(() => contexts.at(-1))
  const definitions = block => block.sourceRanges.filter(r => r.kind === 'definition')
  const sources = () => page.evaluate(() => contexts.at(-1).sourceRanges.map(r => sliceSource(sourceState()[0], r)))
  async function open(text, path = 'pkg/main.py', level = 4) {
    await mount(text, path, ++id, false, level, true)
    await page.evaluate(() => {
      const pos = view.state.doc.toString().indexOf('def run')
      select([[pos, pos]])
    })
    await page.waitForFunction(() => contexts.at(-1)?.name === 'run')
    return current()
  }
  const statement = 'from .helpers import fetch as get'
  const root = 'def run(): return read()'
  const target = 'def read(): return 1'

  await t.test('Python preview preserves folded decorated method, sibling import and exact multiline definition', async () => {
    const body = '@trace\r\n    async def run(self):\r\n        await café(get())\r        return await café("🌿")'
    const helper = 'async def café(\r\n    value,\n):\r\t"""🌿"""\r\n\tif value:\n\t\treturn leaf(value)\r\n\treturn None'
    const text = [statement, 'class Reader:', '    ' + body, '', helper, '', 'def leaf(x): return x'].join('\r\n')
    const block = await open(text, 'pkg/main.py', 2)
    assert.deepEqual(block.sourceRanges.map(r => [r.kind, r.label, r.line, r.endLine]), [
      ['block', 'run', 3, 6], ['import', 'get', 1, 1], ['definition', 'café', 8, 14],
    ])
    assert.deepEqual(await sources(), [body, statement, helper])
    assert.equal(block.imports[0].local, 'get')
    assert.equal(block.rangesPartial, false)
    assert.ok(await page.evaluate(() => foldCount() > 0))
  })

  await t.test('Python preview updates unsaved source and drops stale targets without dropping imports', async () => {
    const caller = 'def run(): return read() + get()'
    await open([statement, target, caller].join('\r\n'))
    const edit = text => page.evaluate(insert => {
      const { from, to } = view.state.doc.line(2)
      view.dispatch({ changes: { from, to, insert } })
    }, text)
    const changed = 'def read():\n    return "🌿"'
    await edit(target.replace('read', 'gone'))
    assert.deepEqual(await sources(), [caller, statement])
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    assert.deepEqual(await sources(), [caller, statement, target])
    await edit(changed)
    assert.deepEqual(await sources(), [caller, statement, changed.replace('\n', '\r\n')])
    assert.equal((await current()).line, 4)
  })

  await t.test('Python preview excludes recursion, enclosing definitions, stubs and ambiguous bindings', async () => {
    for (const text of [
      'def run(): return run()', root + '\n@trace\n' + target, root + '\ndef read(): ...',
      root + '\n' + target + '\n' + target, root + '\n' + target + '\nbroken = (',
      'def run(read): return read()\n' + target, 'def run(): return obj.read()\n' + target,
      'def run():\n    def nested(): return read()\n    return nested()\n' + target,
    ]) assert.deepEqual(definitions(await open(text)), [], text)
    assert.deepEqual(definitions(await open(root + '\n' + target, 'api.pyi')), [])
    const nested = await open('def outer():\n    def run(): return outer() + read()\n    return run()\n' + target)
    assert.deepEqual(await sources(), ['def run(): return outer() + read()', target])
    assert.equal(nested.rangesPartial, true)
  })

  await t.test('Python preview reserves import slots and bounds whole definitions independently of facts', async () => {
    const late = await open('def run():\n' + '    other()\n'.repeat(34) + '    return read()\n' + target)
    assert.equal(late.partial, true)
    assert.equal(late.rangesPartial, false)
    assert.equal(definitions(late)[0].label, 'read')
    const names = Array.from({ length: 16 }, (_, i) => 'a' + i)
    const block = await open([statement, 'def run():', ...names.map(n => '    ' + n + '()'), '    get()',
      ...names.map(n => 'def ' + n + '(): return 1')].join('\n'))
    assert.equal(block.sourceRanges.length, 17)
    assert.equal(block.sourceRanges[1].kind, 'import')
    assert.equal(block.rangesPartial, true)
    assert.deepEqual(definitions(block).map(r => r.label), names.slice(0, 15))
    const padded = (name, size) => ('def ' + name + '(): return "').padEnd(size - 1, 'x') + '"'
    const large = await open([statement, 'def run(): return big(), a(), b(), read(), get()',
      padded('big', 32769), padded('a', 32768), padded('b', 32768), target].join('\n'))
    assert.deepEqual(definitions(large).map(r => [r.label, r.to - r.from]), [['a', 32768], ['read', target.length]])
    assert.equal(large.rangesPartial, true)
  })
}
