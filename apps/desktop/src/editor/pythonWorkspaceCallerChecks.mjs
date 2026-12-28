import assert from 'node:assert/strict'

export async function pythonWorkspaceCallerChecks(t, page, target, scan) {
  const path = '/Users/example/Source Files/pkg/helpers.py'
  const header = 'from .helpers import run as go'
  const calls = text => scan(text, 'pkg/main.py')
  const site = (line, column, local = 'go') => ({ specifier: '.helpers', local, line, column })

  await t.test('Python method calls skip class attributes but keep method and enclosing function shadows', async () => {
    const text = [header, 'class Reader:', '    go = None', '    value = go()',
      '    def read(self): return go()', '    def shadow(self, go): return go()',
      '    def local(self):', '        go = other', '        return go()',
      'def outer(go):', '    class Nested:', '        def read(self): return go()'].join('\n')
    assert.deepEqual(await calls(text), { partial: false, calls: [site(5, 28)] })
  })

  await t.test('Python caller targets require current unique undecorated module functions', async () => {
    const text = '# 🌿\r\nasync def run(\r    value\n):\n    return value'
    assert.equal(await target(text, path, 5), 'run')
    const stale = await page.evaluate(() => contexts.at(-1))
    for (const changed of [text.replace('value', 'other'), '\n' + text, text + '\nrun = other',
      text + '\ndef run(): pass', text + '\nfrom elsewhere import *', text + '\nbroken = (']) {
      assert.equal(await page.evaluate(args => namedExport(...args), [changed, path, stale]), undefined)
    }
    const fn = 'def run(): return 42'
    assert.equal(await target(fn, path), 'run')
    for (const file of ['helpers.pyi', 'bad-name.py', 'pkg/helpers.extra.py']) {
      assert.equal(await target(fn, file), undefined)
    }
    for (const prefix of ['@trace\n', 'class Service:\n    ', 'def outer():\n    ', 'if ready:\n    ']) {
      assert.equal(await target(prefix + fn, path, 2), undefined)
    }
  })

  await t.test('Python sibling call sites preserve aliases, mixed endings and UTF-16 reference selection', async () => {
    const text = [header, 'from .helpers import run', '"🌿";\tgo(); run()', 'def read():\n    return go(go())'].join('\r\n')
      .replace('run\r\n', 'run\r')
    const result = await calls(text)
    assert.deepEqual(result, { partial: false, calls: [site(3, 7), site(3, 13, 'run'), site(5, 12), site(5, 15)] })
    const { line, column, local } = result.calls[3]
    await page.evaluate(props => jump(undefined, false, undefined, undefined, undefined, props),
      { path: 'pkg/main.py', text, target: { line, column, query: local, requestId: 1 } })
    const selected = await page.locator('.glimpse-reference .cm-content').evaluate(node => {
      const { state } = view.constructor.findFromDOM(node)
      const { from, to } = state.selection.main
      const row = state.doc.lineAt(from)
      return [row.number, from - row.from + 1, state.sliceDoc(from, to), state.readOnly]
    })
    assert.deepEqual(selected, [5, 15, 'go', true])
    await page.evaluate(() => jump())
    assert.deepEqual((await calls(text.replace('read()', 'read(go)'))).calls, result.calls.slice(0, 2))
  })

  await t.test('Python callers isolate shadowed scopes and exclude indirect and unsupported uses', async () => {
    const text = [header, 'def a(go): return go()', 'def b():\n    go()\n    go = other',
      'def c(go):\n    def inner(): return go()', 'def d():\n    from lib import go\n    return go()',
      'def e():\n    for go in values: go()', 'def f():\n    with lock as go: go()',
      'def g():\n    def go(): pass\n    return go()', 'def h(ｇo): return go()',
      'def i():\n    try: pass\n    except Error as go: go()', 'def j():\n    match x:\n        case go: go()',
      'obj.go(); go.call(); other(go); alias = go; alias(); (go)()', '"go()" # go()', 'x = lambda go: go()',
      'ys = [go() for go in xs]', 'def real():\n    def inner(): return go()'].join('\n')
    assert.deepEqual(await calls(text), { partial: false, calls: [site(text.split('\n').length, 25)] })
    for (const statement of ['from ..helpers import run as go', 'from .a.helpers import run as go',
      'from helpers import run as go', 'from .helpers import (run as go)', header + ', other',
      'from .main import run as go', 'from .helpers import other as go', 'if ok:\n    ' + header,
      header + '\n' + header, header + '\nfrom .other import run as go', header + '\ngo = other',
      header + '\nfrom lib import *', header + '\ndel go', header + '\nif ready: go = other',
      header + '\ndef f(arg=(go := other)): pass', header + '\nclass C((go := Base)): pass']) {
      assert.deepEqual((await calls(statement + '\ngo()')).calls, [], statement)
    }
  })

  await t.test('Python caller scans fail closed and cap output', async () => {
    const text = header + '\ngo()'
    for (const extra of ['\0', '\nbroken = (', '\n#' + 'x'.repeat(256000)]) {
      assert.deepEqual(await calls(text + extra), { calls: [], partial: true })
    }
    for (const file of ['main.pyi', '../main.py', '/pkg/main.py']) {
      assert.deepEqual((await scan(text, file)).calls, [])
    }
    const result = await calls(header + '\ngo()'.repeat(129))
    assert.equal(result.partial, true)
    assert.equal(result.calls.length, 128)
    assert.deepEqual(result.calls.at(-1), site(129, 1))
  })
}
