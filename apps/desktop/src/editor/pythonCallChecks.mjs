import assert from 'node:assert/strict'

export async function pythonCallChecks(t, page, mount, at) {
  let id = 3400
  async function open(lines, path = 'navigation.py', level = 4) {
    await mount(lines.join('\r\n'), path, ++id, false, level, true)
    return at(1)
  }
  const targets = block => block.facts.filter(f => f.kind === 'call' && f.targetLine)
  const definition = 'def read(value): return value'
  const caller = 'def run(): return read(1)'

  await t.test('Python folded direct calls link both ways by definition and actual callee line', async () => {
    const source = [
      'def start():', '    return read(1) + read(2)', 'class Reader:', '    async def load(self):',
      '        return await read(', '            "🌿")', 'def outer():', '    def inner(): return read(4)',
      '    return inner()', 'async def read(', '    value', '):', '    return read(value) if value else 0',
      'read(5)',
    ]
    const block = await open(source, 'pkg/nav.py', 2)
    const call = line => ({ kind: 'call', label: 'read', line, targetLine: 10 })
    assert.deepEqual(targets(block), [call(2), call(2)])
    assert.deepEqual(targets(await at(4)), [call(5)])
    assert.deepEqual(targets(await at(7)), [])
    assert.deepEqual(targets(await at(8)), [call(8)])
    const target = await at(10)
    assert.deepEqual(targets(target), [call(13)])
    assert.deepEqual(target.callers, [
      { name: 'start', line: 2, excerpt: source[1].trim() }, { name: 'load', line: 5, excerpt: source[4].trim() },
      { name: 'inner', line: 8, excerpt: source[7].trim() }, { name: 'read', line: 13, excerpt: source[12].trim() },
    ])
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await at(1), block)
  })

  await t.test('Python caller links skip shadowed and indirect sites without hiding unrelated functions', async () => {
    const lines = [
      definition, 'def a(read): return read(1)', 'def b():\n    read(1)\n    read = other',
      'def c(read):\n    def inner(): return read(1)', 'def d():\n    import other as read\n    read()',
      'def e():\n    def read(): pass\n    return read()', 'def f():\n    for read in items: read()',
      'def g():\n    alias = read\n    return alias(1), obj.read(), (read)(1), read.call(2)',
      'def h(): return lambda: read(1)', 'def i(): return [read(x) for x in items]',
      'def j():\n    with obj as read: read(2)', 'def k(ｒead): return read(1)',
      'def m():\n    try: pass\n    except Error as read: read()', 'def n(): return "read(1)"',
      'from .helpers import read as remote', 'def external(): return remote(2)',
      'alias = read', 'def via_alias(): return alias(4)', caller,
    ].flatMap(text => text.split('\n'))
    const target = await open(lines)
    assert.deepEqual(target.callers, [{ name: 'run', line: lines.length, excerpt: caller }])
    for (const [i, text] of lines.entries()) {
      if (i && i < lines.length - 1 && text.trimStart().startsWith('def ')) {
        assert.deepEqual(targets(await at(i + 1)), [], text)
      }
    }
    assert.equal(targets(await at(lines.length))[0].targetLine, 1)
  })

  await t.test('Python links reject stubs, duplicate names, decorated, dynamic and incomplete sources', async () => {
    for (const extra of [definition, 'class read: pass', 'read = other', 'from helpers import run as read',
      'from helpers import *', 'if ready: read = other', 'del read', 'ｒead = other', 'exec(source)',
      'globals()["read"] = other', 'broken = (', 'def bad(): return await read(1)',
      'def update():\n    global read\n    read = other']) {
      const target = await open([definition, caller, extra])
      assert.equal(target.callers, undefined, extra)
      assert.deepEqual(targets(await at(2)), [], extra)
    }
    for (const target of ['@trace\n' + definition, 'def read(value): ...', 'if enabled:\n    ' + definition]) {
      const lines = target.split('\n')
      await open([...lines, caller])
      assert.equal((await at(lines.length)).callers, undefined)
      assert.deepEqual(targets(await at(lines.length + 1)), [])
    }
    assert.equal((await open([definition, caller], 'api.pyi')).callers, undefined)
    assert.deepEqual(targets(await at(2)), [])
  })

  await t.test('Python binding changes and undo invalidate both directions and preserve sibling imports', async () => {
    const source = [definition, 'from .helper import fetch as get', 'def run(): return read(get())']
    const original = await open(source)
    const run = await at(3)
    assert.equal(run.imports[0].local, 'get')
    assert.deepEqual(targets(run).map(f => f.label), ['read'])
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.length, insert: '\nread = other' } }))
    assert.deepEqual(targets(await at(3)), [])
    assert.equal((await at(1)).callers, undefined)
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    assert.deepEqual(await at(1), { ...original, revision: 2 })
    assert.deepEqual(await at(3), { ...run, revision: 2 })
    await page.evaluate(() => view.dispatch({ changes: { from: 0, insert: '\n' } }))
    assert.equal(targets(await at(4))[0].targetLine, 2)
    assert.deepEqual((await at(2)).callers, [{ name: 'run', line: 4, excerpt: source[2] }])
  })

  await t.test('Python caller output caps at twelve distinct sites and large files omit links', async () => {
    const many = Array.from({ length: 14 }, (_, i) => 'def use' + i + '(): return read(1)')
    const target = await open([definition, ...many])
    assert.equal(target.partial, true)
    assert.equal(target.callers.length, 12)
    assert.deepEqual(target.callers.at(-1), { name: 'use11', line: 13, excerpt: many[11] })
    assert.equal(targets(await at(15))[0].targetLine, 1)
    const large = await open([definition, caller, '#' + 'a'.repeat(256000)])
    assert.equal(large.callers, undefined)
    assert.deepEqual(targets(await at(2)), [])
  })
}
