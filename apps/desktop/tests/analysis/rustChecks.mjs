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

}
