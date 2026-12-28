import assert from 'node:assert/strict'

export async function rustImportChecks(t, page, { mount, click }) {
  let id = 17200
  const prefix = 'mod helper;\r\nuse self::helper::run;\r\n'
  const start = 'fn start() { run(); }'
  const row = { specifier: 'self::helper', imported: 'run', local: 'run', line: 2 }
  async function open(text, level = 4) {
    await mount(text, 'src/main.rs', ++id, false, level, true)
    return page.evaluate(() => {
      const pos = view.state.doc.toString().indexOf('fn start')
      select([[pos, pos]])
      return contexts.at(-1)
    })
  }

  await t.test('Rust sibling imports follow direct calls across folds, edits and undo without adding local links', async () => {
    const text = prefix + 'use self::helper::skip;\r\nfn start() {\r\n    run();\r\n    run();\r\n}\r\nfn other() { skip(); }'
    const block = await open(text, 2)
    assert.deepEqual(block.imports, [row])
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.ok(block.facts.every(f => !f.targetLine))
    assert.equal(block.callers, undefined)
    await page.evaluate(() => {
      const from = view.state.doc.line(2).to - 4
      view.dispatch({ changes: { from, to: from + 3, insert: 'new' } })
    })
    assert.equal(await page.evaluate(() => contexts.at(-1).imports), undefined)
    await click('Undo')
    assert.deepEqual(await page.evaluate(() => contexts.at(-1).imports), [row])
    assert.deepEqual((await open('mod helper; use self::helper::run; ' + start)).imports, [{ ...row, line: 1 }])
  })

  await t.test('Rust sibling links require unique plain declarations and unshadowed direct calls', async () => {
    for (const source of [
      'use self::helper::run;', '#[path="other.rs"] ' + prefix, 'mod helper;' + prefix,
      prefix + 'fn run() {}', prefix + 'fn r#run() {}', prefix + 'use other::*;',
      prefix + 'use self::helper::run;', prefix + 'make!();', prefix + 'fn broken( {}',
      prefix.replace('mod helper;', 'mod helper {}'), prefix.replace('use', '#[cfg(test)] use'),
      ...['helper::run', 'crate::helper::run', 'self::helper::*', 'self::helper::{run}',
        'self::helper::run as run', 'self::helper::inner::run', 'self::helper::r#run']
        .map(path => 'mod helper; use ' + path + ';'),
    ]) assert.equal((await open(source + '\n' + start))?.imports, undefined, source)
    for (const fn of [
      'fn start(run: fn()) { run(); }', 'fn start() { let (run, _) = x; run(); }',
      'fn start() { let r#run = f; run(); }', 'fn start() { fn run() {} run(); }',
      'fn start() { use x::*; run(); }', 'fn start() { let f = || run(); }',
      'fn start() { self::run(); obj.run(); (run)(); }', 'fn start() { inject!(); run(); }',
      'fn start() { let s = "run()"; }', 'fn start() { #[cfg(test)] run(); }',
    ]) assert.equal((await open(prefix + fn))?.imports, undefined, fn)
  })

  await t.test('Rust import evidence is bounded independently of clipped facts', async () => {
    const names = Array.from({ length: 33 }, (_, n) => 'run' + n)
    const uses = names.map(name => 'use self::helper::' + name + ';').join('\n')
    const calls = names.map(name => name + '();').join(' ')
    const block = await open('mod helper;\n' + uses + '\nfn start() { ' + calls + ' }')
    assert.equal(block.partial, true)
    assert.deepEqual(block.imports.map(item => item.local), names.slice(0, 32))
  })

  await t.test('Rust Peek and reference resolve only unique public functions with exact UTF-16 targets', async () => {
    const resolve = (source, path = 'src/helper.rs', name = 'run') => page.evaluate(args =>
      [findExport(...args), findExportTarget(...args)], [source, path, name])
    assert.deepEqual(await resolve('fn other() {}\r\npub fn\r\n  run() {\r\n    let s = "🍊";\r\n}'),
      [{ line: 2, endLine: 5 }, { line: 3, column: 3, query: 'run' }])
    const valid = 'pub fn run() {}'
    for (const bad of ['fn run() {}', 'pub(crate) fn run() {}', 'pub async fn run() {}', 'pub fn run();',
      'pub fn run(&self) {}', 'pub fn run() { make!(); }', '#[inline] ' + valid, 'impl X { ' + valid + ' }',
      'mod inner { ' + valid + ' }', valid + valid, valid + ' fn private() {}', 'fn private() {} ' + valid, valid + '\nfn r#run() {}', valid + ' use x::*;',
      valid + ' fn broken( {}', 'pub fn r#run() {}', valid + ' '.repeat(128000),
    ]) assert.deepEqual(await resolve(bad), [null, null], bad.slice(0, 80))
    for (const path of ['../helper.rs', '/helper.rs', 'src/helper/mod.rs', 'src/b-ad.rs', 'src/hélper.rs']) {
      assert.deepEqual(await resolve(valid, path), [null, null], path)
    }
    assert.deepEqual(await resolve('pub fn café() {}', 'helper.rs', 'café'), [null, null])
  })
}
