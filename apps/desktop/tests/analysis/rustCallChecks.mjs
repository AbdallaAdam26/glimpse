import assert from 'node:assert/strict'

export async function rustCallChecks(t, page, { mount, key, click }) {
  let id = 10600
  const open = async (text, level = 4, locked = false) => {
    await mount(text, 'lib.rs', ++id, false, level, true, false, undefined, undefined, locked)
    await page.waitForFunction(() => !!contexts.at(-1))
  }
  const at = (line, column = 0) => page.evaluate(([n, offset]) => {
    view.focus()
    const pos = view.state.doc.line(n).from + offset
    select([[pos, pos]])
    return contexts.at(-1)
  }, [line, column])
  const current = () => page.evaluate(() => contexts.at(-1))
  const head = () => page.evaluate(() => view.state.selection.main.head)
  const tooltip = page.locator('.glimpse-definition-peek')
  const definition = 'fn read() {}'
  const caller = 'fn run() { read(); }'

  await t.test('Rust bindings isolate parameter, pattern and local shadows and skip nested, qualified and indirect calls', async () => {
    const unsafe = [
      'fn param(read: fn()) { read(); }', 'fn local() { let read = remote; read(); }',
      'fn tuple() { let (read, _) = pair; read(); }', 'fn branch() { if let Some(read) = x { read(); } }',
      'fn field() { let S { read } = s; read(); }', 'fn each() { for read in it { read(); } }',
      'fn arm() { match x { Some(read) => read(), _ => () } }', 'fn nested() { fn read() {} read(); }',
      'fn alias() { use x::go as read; read(); }', 'fn glob() { use x::*; read(); }',
      'fn wrap() { let f = || read(); }', 'fn path() { self::read(); x.read(); (read)(); }',
      'fn mac() { inject!(); read(); }', 'fn conditional() { #[cfg(test)] read(); }',
      'fn indirect() { let f = read; f(); }', 'impl Thing { fn method(&self) { read(); } }',
      'mod inner { fn local() { read(); } }',
    ]
    await open([definition, ...unsafe, caller].join('\n'))
    assert.deepEqual((await current()).callers, [{ name: 'run', line: unsafe.length + 2, excerpt: caller }])
    for (const [i, line] of unsafe.entries()) {
      const block = await at(i + 2, line.lastIndexOf('read'))
      assert.ok(!block?.facts.some(fact => fact.targetLine), line)
      const before = await head()
      await key('F12')
      assert.equal(await head(), before, line)
      await key('Alt+F12')
      assert.equal(await tooltip.count(), 0, line)
    }
  })

  await t.test('Rust links fail closed for imports, macro expansion, attributes, duplicates, methods and invalid source', async () => {
    for (const extra of [
      definition, 'fn r#read() {}', 'struct read(u8);', 'const read: fn() = run;',
      'use other::read;', 'use other::go as read;', 'use other::*;', 'make_items!();',
      '#[cfg(test)] fn read() {}', 'fn broken() { let x = ; }', 'fn bad();',
    ]) {
      await open([definition, caller, extra].join('\n'))
      assert.equal((await current()).callers, undefined, extra)
      assert.equal((await at(2)).facts[0].targetLine, undefined, extra)
    }
    await open(caller + ' ' + definition)
    assert.equal((await current()).facts[0].targetLine, undefined)
    for (const target of ['#[cfg(test)] fn read() {}', 'impl A { fn read() {} }', 'mod nested { fn read() {} }']) {
      await open(caller + '\n' + target)
      assert.equal((await current()).facts[0].targetLine, undefined, target)
    }
  })

  await t.test('Rust recursive callers are bounded and oversized files omit links', async () => {
    const owners = Array.from({ length: 12 }, (_, i) => 'fn use' + i + '() { read(); }')
    await open(['fn read() { read(); }', ...owners].join('\n'))
    const block = await current()
    assert.equal(block.facts[0].targetLine, 1)
    assert.equal(block.callers.length, 12)
    assert.deepEqual(block.callers[0], { name: 'read', line: 1, excerpt: 'fn read() { read(); }' })
    assert.equal(block.partial, true)
    await open([definition, 'fn run() { ' + 'read();'.repeat(129) + ' }'].join('\n'))
    await at(1, 3)
    await key('Shift+F12')
    assert.equal(await head(), 3)
    await open([definition, caller, ' '.repeat(128000)].join('\n'))
    assert.equal((await current()).callers, undefined)
    assert.equal((await at(2)).facts[0].targetLine, undefined)
  })
}
