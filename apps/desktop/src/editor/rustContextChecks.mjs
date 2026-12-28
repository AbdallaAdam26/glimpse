import assert from 'node:assert/strict'

export async function rustContextChecks(t, page, { mount, click }) {
  let id = 5800
  const open = (text, level = 4) => mount(text, 'src/lib.rs', ++id, false, level, true)
  const current = () => page.evaluate(() => contexts.at(-1))
  const at = (line, offset = 0) => page.evaluate(([n, offset]) => {
    const pos = view.state.doc.line(n).from + offset
    select([[pos, pos]])
    return contexts.at(-1)
  }, [line, offset])
  const slice = (text, range) => page.evaluate(args => sliceSource(...args), [text, range])
  const fact = (kind, label, line) => ({ kind, label, line })

  await t.test('Rust Context is separate from import, call path and reference analysis', async () => {
    assert.deepEqual(await page.evaluate(() => ['x.rs', 'x.RS', 'x.ts', 'x.py', 'x.txt'].map(path =>
      [supportsContext(path), supportsAnalysis(path)])), [[true, false], [true, false], [true, true], [true, true], [false, false]])
    const text = 'fn main() { use crate::go; go(); }'
    await open(text)
    const block = await current()
    assert.deepEqual(block.facts, [fact('call', 'go', 1)])
    for (const key of ['imports', 'callers', 'branchFlow', 'summary', 'insights']) assert.equal(key in block, false)
    assert.equal(await page.evaluate(text => callPath('lib.rs', text, contexts.at(-1)), text), null)
  })

  await t.test('Rust Context follows folded attributed impl methods with exact docs and mixed ending ranges', async () => {
    const lines = [
      'impl Client {', '    /// Read 🌿.', '    /// Extra detail.', '    #[inline]',
      '    pub async fn café(', '        &self, x: u32,', '    ) -> u32 {',
      '        if !valid(x) { return 0; }', '        let value = load::<u32>(x)', '            .await;',
      '        let f = || hidden();', '        trace!(skip());', '        fn local() { nested(); }',
      '        return finish(value);', '    }', '}',
    ]
    const text = lines.join('\r\n').replace('load::<u32>(x)\r\n', 'load::<u32>(x)\r').replace('🌿.\r\n', '🌿.\n')
    await open(text, 2)
    assert.equal(await current(), null)
    const block = await at(4)
    assert.equal(block.name, 'café')
    assert.equal(block.kind, 'method')
    assert.equal(block.line, 5)
    assert.equal(block.endLine, 15)
    assert.equal(block.signature, 'pub async fn café(\n        &self, x: u32,\n    ) -> u32')
    assert.equal(block.documentation, 'Read 🌿.\nExtra detail.')
    assert.equal(block.partial, false)
    assert.deepEqual(block.facts, [
      fact('guard', 'if !valid(x)', 8), fact('call', 'valid', 8), fact('return', 'return 0', 8),
      fact('call', 'load', 9), fact('await', '.await', 10),
      fact('return', 'return finish(value)', 14), fact('call', 'finish', 14),
    ])
    const [body, docs] = block.sourceRanges
    assert.deepEqual([body.kind, body.line, body.endLine, docs.kind, docs.line, docs.endLine], ['block', 4, 15, 'documentation', 2, 3])
    assert.equal(await slice(text, body), text.slice(text.indexOf('#['), text.lastIndexOf('\r\n')))
    assert.equal(await slice(text, docs), '/// Read 🌿.\n    /// Extra detail.')
    assert.deepEqual(await at(4, 8), block)
    assert.equal(await at(11, 20), null)
    assert.equal(await at(12, 14), null)
    assert.deepEqual((await at(13)).facts, [fact('call', 'nested', 13)])
    assert.deepEqual(await at(14), block)
    assert.equal(await at(16), null)
    assert.ok(await page.evaluate(() => foldCount() > 0))
  })

  await t.test('Rust facts skip nested scopes, macros, indirect calls and non-guard branches', async () => {
    const text = [
      '/** Actual docs. */', 'fn run() {', '    let f = move || { return hidden(); };',
      '    let a = async { inner().await };', '    const X: usize = other();', '    trace!(fake());',
      '    obj.go(); (handler)();', '    if flag { return 1; } else { return 2; }',
      '    if flag { log(); return 3; }', '    return wrap(|| secret());', '}',
    ].join('\n')
    await open(text)
    const block = await at(2)
    assert.equal(block.documentation, 'Actual docs.')
    assert.deepEqual(block.facts, [
      fact('return', 'return 1', 8), fact('return', 'return 2', 8), fact('call', 'log', 9),
      fact('return', 'return 3', 9), fact('return', 'return', 10), fact('call', 'wrap', 10),
    ])
    assert.equal(block.partial, true)
    await open('//! module\n/// detached\n\nfn r#match() { 5 } fn second() { done(); }')
    const first = await at(4)
    assert.equal(first.documentation, undefined)
    assert.equal(first.name, 'r#match')
    assert.deepEqual(first.facts, [])
    assert.equal((await at(4, 26)).name, 'second')
  })

  await t.test('Rust Context invalidates on rapid edits, malformed input, undo and file changes', async () => {
    const original = 'fn run() { first(); }'
    await open(original)
    const replace = text => page.evaluate(insert => {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert }, selection: { anchor: 0 } })
      return contexts.at(-1)
    }, text)
    const edited = await replace('fn run() { fresh(); }')
    assert.equal(edited.revision, 1)
    assert.deepEqual(edited.facts, [fact('call', 'fresh', 1)])
    await click('Undo')
    assert.deepEqual((await current()).facts, [fact('call', 'first', 1)])
    assert.equal((await current()).revision, 2)
    for (const text of ['fn run() { first(', 'fn run() { let x = ; }', 'fn run() { bad().await; }', 'fn run();']) {
      assert.equal(await replace(text), null)
    }
    assert.equal((await replace('fn now() { done(); }')).name, 'now')
    await open('impl { fn broken() { wrong(); } }')
    assert.equal(await at(1, 12), null)
    await open('impl A { fn run() { go(); }')
    assert.equal(await at(1, 13), null)
    await mount('fn run() {}', 'file.txt', ++id, false, 4, true)
    assert.equal(await current(), null)
  })

  await t.test('Rust Context caps evidence and labels while keeping exact complete source or failing closed', async () => {
    const text = '/// ' + 'é'.repeat(802) + '\nfn run() {\n' + '    go();\n'.repeat(33) + '}'
    await open(text)
    const block = await at(2)
    assert.equal(block.documentation.length, 800)
    assert.equal(block.partial, true)
    assert.equal(block.facts.length, 32)
    assert.equal(block.facts.at(-1).line, 34)
    assert.equal(await slice(text, block.sourceRanges[0]), text.slice(text.indexOf('fn')))
    await open('fn run() { return "' + 'x'.repeat(91) + '🌿"; }')
    const clipped = await current()
    assert.equal(clipped.partial, true)
    assert.equal(clipped.facts[0].label.length, 99)
    await open('fn run() { ' + '('.repeat(130) + 'call()' + ')'.repeat(130) + ' }')
    assert.equal(await current(), null)
    await open('fn run() { ' + ' '.repeat(128000) + '}')
    assert.equal(await current(), null)
  })
}
