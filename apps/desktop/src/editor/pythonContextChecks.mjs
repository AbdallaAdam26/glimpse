import assert from 'node:assert/strict'
import { pythonRangeChecks } from './pythonRangeChecks.mjs'
import { pythonCallChecks } from './pythonCallChecks.mjs'

export async function pythonContextChecks(t, page, mount) {
  const current = () => page.evaluate(() => contexts.at(-1))
  const at = line => page.evaluate(n => {
    const pos = view.state.doc.line(n).from
    select([[pos, pos]])
    return contexts.at(-1)
  }, line)
  const replace = text => page.evaluate(insert => {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert }, selection: { anchor: 0 } })
    return contexts.at(-1)
  }, text)

  await t.test('Python folded decorated method has precise Unicode source, facts and nested scopes', async () => {
    const lines = [
      'class Service:', '    @cache("🌿")', '    @other', '    async def lire(',
      '        self, clé: str', '    ) -> str:', '        """Read 🌿. Extra detail."""',
      '        if not valid(clé):', '            raise Missing(clé)',
      '        @wrap', '        def helper():', '            return inner()',
      '        class Nested:', '            def run(self): return deeper()',
      '        callback = lambda: skip()', '        records = [hide(v) for v in items]',
      '        return await self.load(clé)', '', 'value = 1',
    ]
    const source = lines.join('\r\n')
    await mount(source, 'service.py', 911, false, 2, true)
    assert.equal(await current(), null)
    const block = await at(2)
    assert.equal(block.name, 'lire')
    assert.equal(block.kind, 'method')
    assert.equal(block.line, 4)
    assert.equal(block.endLine, 17)
    assert.equal(block.signature, lines.slice(3, 6).join('\n').trim())
    assert.equal(block.documentation, 'Read 🌿. Extra detail.')
    assert.equal(block.partial, false)
    assert.equal(block.sourceRanges.length, 1)
    const [range] = block.sourceRanges
    assert.equal(range.line, 2)
    assert.equal(range.endLine, 17)
    assert.equal(await page.evaluate(args => sliceSource(...args), [source, range]), lines.slice(1, 17).join('\r\n').trimStart())
    assert.deepEqual(block.facts, [
      { kind: 'guard', line: 8, label: 'if not valid(clé)' },
      { kind: 'call', line: 8, label: 'valid' },
      { kind: 'throw', line: 9, label: 'raise Missing(clé)' },
      { kind: 'call', line: 9, label: 'Missing' },
      { kind: 'return', line: 17, label: 'return await self.load(clé)' },
      { kind: 'await', line: 17, label: 'await self.load(clé)' },
      { kind: 'call', line: 17, label: 'self.load' },
    ])
    for (const key of ['imports', 'callers', 'summary', 'branchFlow']) assert.equal(key in block, false)
    assert.deepEqual(await at(6), block)
    const nested = await at(10)
    assert.equal(nested.kind, 'function')
    assert.deepEqual(nested.summary, { text: 'Returns the result of inner.', line: 12 })
    assert.equal(await at(13), null)
    assert.equal((await at(14)).kind, 'method')
    assert.deepEqual(await at(17), block)
    assert.equal(await at(18), null)
    assert.ok(await page.evaluate(() => foldCount() > 0))
  })

  await t.test('Python summaries follow edits, clear malformed input and omit unsupported behavior', async () => {
    await mount('def get(名):\n    "Real docs."\n    return 名', 'live.py', 912, false, 4, true)
    assert.deepEqual((await current()).summary, { text: 'Returns 名.', line: 3 })
    const edited = await replace('async def get(key):\n    return await cache.read(key)')
    assert.deepEqual(edited.summary, { text: 'Awaits and returns the result of cache.read.', line: 2 })
    assert.equal(edited.revision, 1)
    assert.equal(edited.documentation, undefined)
    assert.equal(await replace('def get():\n    return unfinished('), null)
    assert.equal(await replace('def get():\n    """unfinished'), null)
    const next = await replace('def get():\n    return fresh()')
    assert.equal(next.revision, 4)
    assert.deepEqual(next.summary, { text: 'Returns the result of fresh.', line: 2 })
    assert.equal(await replace('def get(): return run(await load())'), null)
    assert.equal((await replace('def get(): return run((yield value))')).summary, undefined)
    const conditional = await replace('def get(): return a if ok else b')
    assert.deepEqual(conditional.summary, { text: 'Returns a when ok is truthy and b otherwise.', line: 1 })
    assert.equal(conditional.branchFlow.form, 'conditional')
    for (const expr of ['a, b', 'a if ok else b if other else c', 'lambda: hidden()', '[hidden(v) for v in data]', 'run(hidden(v) for v in data)']) {
      const block = await replace('def get(): return ' + expr)
      assert.equal(block.summary, undefined)
      assert.ok(!JSON.stringify(block.facts).includes('hidden'))
    }
    assert.equal(await replace('value = 1'), null)
  })

  await t.test('Python stubs have signatures and ranges without invented execution or bindings', async () => {
    await mount('class API:\n    @classmethod\n    def read(cls) -> str: ...\n', 'api.pyi', 913, false, 2, true)
    const stub = await at(3)
    assert.equal(stub.kind, 'method')
    assert.equal(stub.signature, 'def read(cls) -> str:')
    assert.equal(stub.sourceRanges[0].line, 2)
    assert.equal(stub.sourceRanges[0].endLine, 3)
    assert.deepEqual(stub.facts, [])
    assert.equal(stub.summary, undefined)
    assert.equal(stub.partial, false)
  })

  await t.test('Python context bounds excerpts and fact count independently of the full range', async () => {
    const text = 'def work():\n    """' + '🌿'.repeat(500) + '"""\n' + '    work()\n'.repeat(50)
    await mount(text, 'bounds.py', 914, false, 4, true)
    const block = await current()
    assert.equal(block.partial, true)
    assert.equal(block.documentation, '🌿'.repeat(400))
    assert.equal(block.facts.length, 32)
    assert.equal(block.facts[0].targetLine, 1)
    assert.equal(block.callers.length, 12)
    assert.deepEqual(block.callers[0], { name: 'work', line: 3, excerpt: 'work()' })
    assert.equal(block.sourceRanges[0].to, text.length - 1)
    assert.equal(block.summary, undefined)
  })
  await pythonCallChecks(t, page, mount, at)
  await pythonRangeChecks(t, page, mount)
}
