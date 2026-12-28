import assert from 'node:assert/strict'

const source = [
  'pub mod api {', '    pub struct 记录 {', '        id: u32,', '    }',
  '    impl 记录 {', '        /// Read a', '        /// record. More details.', '        #[inline]',
  '        pub async fn café(', '            &self,', '            x: u32,', '        ) -> u32 {',
  '            fn inner(n: u32) -> u32 { n }', '            let first = 1;',
  '            if x == 0 { return 0; }', '            let value = inner(x);',
  '            let adjusted = value + first;', '            adjusted', '        }', '    }', '}',
  'fn 𐐀run() { let s = "🌿 fn fake() {}"; }', '',
].join('\r\n')

export async function rustChecks(t, page, { mount, click, key, latest, selection }) {
  const outline = () => page.evaluate(() => outlines.at(-1))
  const content = () => page.locator('.cm-content').innerText()
  const line = () => page.evaluate(() => view.state.doc.lineAt(view.state.selection.main.head).number)
  const item = (name, kind, line, endLine = line) => ({ name, kind, line, endLine })

  await t.test('Rust call argument errors propagate across shared expression offsets and leave broken code visible', async () => {
    const text = ['fn broken() {', '    broken_call(,);', '    keep_visible();', '}',
      'fn valid() {', '    hide_valid();', '}'].join('\n')
    await mount(text, 'broken.rs', 5730, true, 2)
    assert.deepEqual(await outline(), [item('valid', 'function', 5, 7)])
    assert.match(await content(), /broken_call\(,\);/)
    assert.match(await content(), /keep_visible/)
    assert.doesNotMatch(await content(), /hide_valid/)
    await page.evaluate(() => {
      const from = view.state.doc.toString().indexOf(',')
      view.dispatch({ changes: { from, to: from + 1, insert: 'value' } })
    })
    assert.deepEqual(await outline(), [item('broken', 'function', 1, 4), item('valid', 'function', 5, 7)])
  })

  await t.test('Rust outline, summary and preview use exact Unicode names, signatures and source lines', async () => {
    await mount(source, 'src/lib.rs', 5700, true, 1, true)
    assert.deepEqual(await outline(), [
      item('api', 'module', 1, 21), item('记录', 'struct', 2, 4), item('café', 'method', 9, 19),
      item('inner', 'function', 13), item('𐐀run', 'function', 22),
    ])
    const rows = page.locator('.glimpse-symbols button')
    assert.equal(await rows.count(), 5)
    await click('Summary')
    assert.match(await content(), /pub async fn café\(\s+&self,\s+x: u32,\s+\) -> u32/)
    assert.equal(await page.locator('.glimpse-doc').innerText(), 'Read a record.')
    assert.doesNotMatch(await content(), /More details|inner|adjusted|id: u32/)
    await click('Preview')
    assert.match(await content(), /if x == 0[\s\S]*inner\(x\)[\s\S]*adjusted/)
    assert.match(await content(), /lines 13–14/)
    assert.doesNotMatch(await content(), /let first|let adjusted/)
    await click('Source')
    assert.deepEqual(await page.locator('.cm-line').allTextContents(), source.split('\r\n'))
    const color = token => page.locator('.cm-content span').filter({ hasText: token }).first().evaluate(el => getComputedStyle(el).color)
    assert.notEqual(await color(/^fn$/), await color(/^记录$/))
    await click('Symbol outline')
    await rows.filter({ hasText: 'inner' }).click()
    assert.equal(await line(), 13)
    await key('F6')
    await key('k')
    assert.equal(await line(), 9)
    await key('j')
    assert.equal(await line(), 13)
    await key('Escape')
    assert.equal(await page.evaluate(() => contexts.at(-1)?.name), 'inner')
    assert.equal(await latest(), undefined)
  })

  await t.test('Rust trait, module, impl and nested local declarations keep distinct ranges', async () => {
    const text = ['mod a;', 'enum Kind { A, B }', 'trait Reader {', '    type Out;', '    fn read(&self);', '}',
      'impl Reader for Kind {', '    type Out = u32;', '    #[inline]', '    fn read(&self) {',
      '        struct Local;', '        impl Local { fn new() -> Self { Local } }', '    }', '}',
      'const MAX: u32 = 1;', 'static LABEL: &str = "fn hidden() {}";', 'type Id = u32;',
      'macro_rules! make { () => { fn generated() {} } }', 'fn r#match() {}', 'const _: Id = 1;'].join('\n')
    await mount(text, 'lib.RS', 5701, true, 2)
    assert.deepEqual(await outline(), [
      item('a', 'module', 1), item('Kind', 'enum', 2), item('Reader', 'trait', 3, 6),
      item('Out', 'type', 4), item('read', 'method', 5), item('Out', 'type', 8),
      item('read', 'method', 10, 13), item('Local', 'struct', 11), item('new', 'method', 12),
      item('MAX', 'constant', 15), item('LABEL', 'static', 16), item('Id', 'type', 17),
      item('make', 'macro', 18), item('r#match', 'function', 19),
    ])
    await page.evaluate(() => jump({ line: 12, requestId: 1 }))
    assert.equal(await line(), 12)
    assert.match(await content(), /impl Local/)
  })

  await t.test('Rust toggles a nested struct or method without collapsing its module', async () => {
    await mount(source, 'nested.rs', 5704, true, 2)
    for (const [target, shown] of [[2, 'id: u32'], [9, 'fn inner']]) {
      await page.evaluate(line => jump({ line, requestId: line }), target)
      await key('F6')
      await key('Space')
      assert.ok((await content()).includes(shown))
      assert.match(await content(), /impl 记录/)
      await key('Space')
      assert.ok(!(await content()).includes(shown))
      await key('Escape')
    }
  })

  await t.test('Rust folded edits reveal before deletion and undo restores CRLF and symbols', async () => {
    await mount(source, 'edit.rs', 5702, true, 2)
    await page.evaluate(() => { view.focus(); select([[view.state.doc.length, 0]]) })
    const before = await selection()
    await key('Backspace')
    await page.locator('.glimpse-review').waitFor()
    assert.deepEqual(await selection(), before)
    assert.equal(await latest(), undefined)
    assert.equal(await page.evaluate(() => foldCount()), 0)
    await key('Backspace')
    assert.equal(await latest(), '')
    assert.deepEqual(await outline(), [])
    await click('Undo')
    assert.equal(await latest(), source)
    assert.equal((await outline())[2].name, 'café')
  })

  await t.test('Rust malformed bodies stay visible and references activate only after repair', async () => {
    const text = 'fn read() {}\nfn main() { read(); }\nfn broken() { let x = ; }\nfn unfinished( {'
    await mount(text, 'broken.rs', 5703, true, 2, true)
    assert.deepEqual(await outline(), [item('read', 'function', 1), item('main', 'function', 2)])
    assert.match(await content(), /let x = ;/)
    await click('Source')
    await page.evaluate(() => {
      view.focus()
      const pos = view.state.doc.toString().indexOf('read();')
      select([[pos, pos]])
    })
    const start = await selection()
    for (const shortcut of ['F12', 'Shift+F12', 'Alt+F12']) {
      await key(shortcut)
      assert.deepEqual(await selection(), start)
    }
    assert.equal(await page.locator('.glimpse-definition-peek').count(), 0)
    await page.evaluate(() => select([[3, 7]]))
    assert.equal(await page.locator('.glimpse-reference-highlight').count(), 0)
    assert.equal(await page.evaluate(() => contexts.at(-1)?.name), 'read')
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.line(3).from, to: view.state.doc.length, insert: 'fn fresh() {}' } }))
    assert.equal((await outline()).at(-1).name, 'fresh')
    assert.deepEqual(await page.evaluate(() => contexts.at(-1).callers), [
      { name: 'main', line: 2, excerpt: 'fn main() { read(); }' },
    ])
    await page.evaluate(() => select([[3, 3]]))
    await key('Shift+F12')
    assert.equal(await line(), 2)
    await key('F12')
    assert.equal(await line(), 1)
  })
}
