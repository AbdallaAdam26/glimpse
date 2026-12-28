import assert from 'node:assert/strict'

export async function pythonImportChecks(t, page, mount) {
  let key = 2300
  const direct = 'from .helpers import foo'
  const locate = (text, path = 'pkg/helpers.py', name = 'foo') =>
    page.evaluate(args => [findExport(...args), findExportTarget(...args)], [text, path, name])
  async function open(text, path = '/pkg/main.py') {
    await mount(text, path, ++key, false, 2, true)
    return page.evaluate(() => {
      const pos = view.state.doc.toString().indexOf('def run')
      select([[pos, pos]])
      return contexts.at(-1)
    })
  }

  await t.test('Python relative aliases preserve precise folded preview evidence and invalidate on edits', async () => {
    const statement = direct + ' as bar'
    const text = ['# 🌿', statement + ' # use', 'class App:', '    async def run(self):',
      '        bar()', '        return await bar()'].join('\r\n')
    const block = await open(text)
    assert.deepEqual(block.imports, [{ specifier: '.helpers', imported: 'foo', local: 'bar', line: 2 }])
    assert.ok(block.facts.every(f => !f.targetLine))
    const [, range] = block.sourceRanges
    assert.equal(range.kind, 'import')
    assert.equal(await page.evaluate(args => sliceSource(...args), [text, range]), statement)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    const changed = await page.evaluate(() => {
      view.dispatch({ changes: { from: view.state.doc.line(2).from, to: view.state.doc.line(2).to, insert: 'bar = None' } })
      return contexts.at(-1)
    })
    assert.ok(changed.revision > block.revision)
    assert.equal(changed.imports, undefined)
    assert.deepEqual(changed.sourceRanges.map(r => r.kind), ['block'])
  })

  await t.test('Python imports require direct body references with a unique binding', async () => {
    const run = 'def run(): return foo()'
    const nested = direct + '\ndef run():\n    def inner(): return foo()\n    return inner()'
    assert.equal((await open(nested)).imports, undefined)
    const inner = await page.evaluate(() => {
      const pos = view.state.doc.toString().indexOf('def inner')
      select([[pos, pos]])
      return contexts.at(-1)
    })
    assert.deepEqual(inner.imports, [{ specifier: '.helpers', imported: 'foo', local: 'foo', line: 1 }])
    assert.equal((await open('from .foo import foo\ndef other(foo): pass\n' + run)).imports[0].local, 'foo')
    for (const text of ['def run(foo): return foo()', 'def outer(foo):\n    ' + run,
      'def run():\n    return foo()\n    foo = other', 'foo = other\n' + run,
      'def run():\n    import foo\n    return foo()', 'def run(): return call(foo=obj.foo) # foo()',
      'def run(): return "foo()"', 'def run(): return lambda: foo()', 'def run(): return [foo() for x in xs]',
      'def run():\n    for foo in xs: return foo()', 'def run(ｆoo): return foo()',
      'def run():\n    with lock as foo: return foo()', 'def run(): return sum(foo(x) for x in xs)',
      'def run():\n    match obj:\n        case Item(foo=1): pass',
      'def run():\n    try: pass\n    except Exception as foo: return foo()',
      'from .more import *\n' + run, direct + '\n' + run, run + '\nbroken = (']) {
      const block = await open(direct + '\n' + text)
      assert.equal(block?.name, 'run', text)
      assert.equal(block.imports, undefined, text)
    }
    for (const statement of ['from ..helpers import foo', 'from .pkg.helpers import foo', 'from . import foo',
      'from helpers import foo', 'from .helpers import (foo)', direct + ', other', 'from .main import foo',
      'from .hélpers import foo', 'if ready:\n    ' + direct]) {
      assert.equal((await open(statement + '\n' + run)).imports, undefined, statement)
    }
    assert.equal((await open(direct + '\n' + run, 'main.pyi')).imports, undefined)
  })

  await t.test('Python import previews bound supporting ranges and flag omitted evidence', async () => {
    const names = Array.from({ length: 17 }, (_, i) => 'value' + i)
    const lines = names.map(name => 'from .helpers import ' + name)
    const block = await open([...lines, 'def run(): return [' + names.join(', ') + ']'].join('\n'))
    assert.deepEqual(block.imports.map(row => row.local), names.slice(0, 16))
    assert.equal(block.sourceRanges.length, 17)
    assert.equal(block.rangesPartial, true)
  })

  await t.test('Python export ranges include decorators and reference targets select exact definition names', async () => {
    const text = '# 🌿\r\n@trace\rasync def foo(x):\n    return x\nother = 1'
    assert.deepEqual(await locate(text), [{ line: 2, endLine: 4 }, { line: 3, column: 11, query: 'foo' }])
    assert.deepEqual(await locate('class foo: pass'), [{ line: 1, endLine: 1 }, { line: 1, column: 7, query: 'foo' }])
    const fn = 'def foo(): pass'
    for (const source of ['def outer():\n    ' + fn, 'if test:\n    ' + fn, direct, 'foo = 1',
      fn + '\n' + fn, fn + '\nclass foo: pass', fn + '\na = foo = 1', fn + '\nfrom other import *',
      fn + '\nfoo += 1', fn + '\nｆoo = other', fn + '\nx = (', 'def foo():\n', fn + '\n#' + 'a'.repeat(256000)]) {
      assert.deepEqual(await locate(source), [null, null], source.slice(0, 60))
    }
    for (const path of ['pkg/helpers.pyi', '../helpers.py', 'pkg/a.b.py', '/pkg/helpers.py']) {
      assert.deepEqual(await locate(fn, path), [null, null], path)
    }
  })
}
