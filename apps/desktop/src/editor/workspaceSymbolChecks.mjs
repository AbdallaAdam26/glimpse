import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { symbolCaseChecks } from './symbolCaseChecks.mjs'
import { symbolFilterChecks } from './symbolFilterChecks.mjs'

export async function workspaceSymbolChecks(t, page, mount) {
  const { outputFiles } = await build({
    absWorkingDir: import.meta.dirname, entryPoints: ['workspaceSymbols.ts'],
    bundle: true, write: false, globalName: 'symbolSearch',
  })
  await page.addScriptTag({ content: outputFiles[0].text })
  const search = (text, query, path = 'src/read.ts', filter, ignoreCase, exactName) =>
    page.evaluate(args => symbolSearch.workspaceSymbols(...args), [path, text, query, filter, ignoreCase, exactName])
  const hit = (name, kind, line, column) => ({ name, kind, line, column })
  const none = { matches: [], truncated: false }
  await symbolCaseChecks(t, page, mount, search, hit)
  await symbolFilterChecks(t, search, hit)

  await t.test('workspace symbols open the exact UTF-16 name through folds, tabs, CRLF and nested declarations', async () => {
    const prefix = '\t/* 🌿 read */ '
    const text = '// read\r\nexport function\r\nouter() {\r  function /* read */\n' +
      prefix + '𐐀readCafé() { return "read" }\r\n}'
    const result = await search(text, 'read')
    assert.deepEqual(result, { matches: [hit('𐐀readCafé', 'function', 5, prefix.length + 1)], truncated: false })
    const { name, line, column } = result.matches[0]
    await mount(text, 'src/read.ts', 2101, false, 2)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    await page.evaluate(request => jump(undefined, false, undefined, undefined, request),
      { requestId: 1, query: name, line, column })
    assert.deepEqual(await page.evaluate(() => {
      const { from, to } = view.state.selection.main
      return [view.state.sliceDoc(from, to), view.hasFocus, foldCount(), searchResults, changes]
    }), [name, true, 0, [[1, null]], []])
    assert.deepEqual(await search(text, 'Read'), none)
  })

  await t.test('symbols keep duplicate names and ignore references, comments and dynamic keys', async () => {
    const first = 'class A { read(){} } class B { '
    const text = first + 'read(){} [read](){} [foo /* read */](){} }\n' +
      'const obj = { read: () => 1 }; obj.read(); const msg = "read";\n' +
      'namespace Top /* read */ . UI {}\n// function read() {}'
    assert.deepEqual(await search(text, 'ead'), { matches: [
      hit('read', 'method', 1, 11), hit('read', 'method', 1, first.length + 1), hit('read', 'method', 2, 15),
    ], truncated: false })
    assert.deepEqual(await search('namespace App.UI { export class Card {} }', 'p.U'), {
      matches: [hit('App.UI', 'namespace', 1, 11)], truncated: false,
    })
    assert.deepEqual(await search('export default function () { return read() }', 'read'), none)
  })

  await t.test('workspace symbols use the declared binding and grammar of each supported file', async () => {
    for (const ext of ['js', 'ts', 'mjs', 'cjs', 'mts', 'cts', 'jsx', 'tsx']) {
      const text = 'export const\n  readView = () => ' + (ext.endsWith('x') ? '<readView/>' : '42')
      assert.deepEqual(await search(text, 'View', 'lib/use.' + ext), {
        matches: [hit('readView', 'function', 2, 3)], truncated: false,
      })
    }
    const source = '@read\r\nclass Reader:\r\n    @read\r\n    async def readÉ(\r\n        self\r\n    ):\r\n        def readInner(): ...'
    for (const ext of ['py', 'pyi']) {
      assert.deepEqual(await search(source, 'read', 'app.' + ext), {
        matches: [hit('readÉ', 'method', 4, 15), hit('readInner', 'function', 7, 13)], truncated: false,
      })
    }
  })

  await t.test('multiline method and signature hits start at the name, even after same-name decorators', async () => {
    const source = [
      'class Service {', '  @trace("read")', '  #read(', '    id: number', '  ) {}', '}',
      'interface API {', '  read(', '    id: number', '  ): void', '}',
      'declare function', '  read(id: number): void;',
    ].join('\r\n')
    assert.deepEqual(await search(source, 'read'), { matches: [
      hit('#read', 'method', 3, 3), hit('read', 'method', 8, 3), hit('read', 'function', 13, 3),
    ], truncated: false })
  })

  await t.test('invalid queries and incomplete or unsupported workspace files fail closed', async () => {
    const text = 'function read() {}'
    for (const query of ['', '\r', '\n', 'a\0', '\uD800', '🌿'.repeat(33), null, 123]) {
      assert.equal(await search(text, query), null)
    }
    assert.deepEqual(await search('', 'read'), none)
    assert.equal(await search(text, 'read', 'app.txt'), null)
    assert.equal(await search('fn read() {}\nfn broken( {', 'read', 'src/lib.rs'), null)
    assert.equal(await search('fn read() {}' + ' '.repeat(256000), 'read', 'lib.rs'), null)
    assert.equal(await search(text + ' function bad(', 'read'), null)
    assert.equal(await search('def read(): pass\ndef bad(', 'read', 'a.py'), null)
    assert.equal(await search(text + ' '.repeat(256000), 'read'), null)
    assert.equal(await search(text + '\0', 'read'), null)
    assert.equal(await search(text + ' // \uDFFF', 'read'), null)
  })

  await t.test('Rust workspace symbols target raw methods and nested Unicode names in the original source', async () => {
    const prefix = '\t/* 🌿 match */ '
    const nested = '\tlet _ = "🌿"; fn '
    const text = [
      'struct Reader;', 'impl Reader {', '    #[inline]', '    pub fn',
      prefix + 'r#match(&self) {', nested + '𐐀match记录() {}', '    }', '}',
    ].join('\r\n')
    const result = await search(text, 'match', 'src/lib.rs')
    assert.deepEqual(result, { matches: [
      hit('r#match', 'method', 5, prefix.length + 1),
      hit('𐐀match记录', 'function', 6, nested.length + 1),
    ], truncated: false })
    assert.deepEqual(await search(text, '记录', 'src/lib.rs'), { matches: [result.matches[1]], truncated: false })
    assert.deepEqual(await search(text, 'Match', 'src/lib.rs'), none)
    await mount(text, 'src/lib.rs', 2102, false, 2)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    for (const { name, line, column } of result.matches) {
      await page.evaluate(request => jump(undefined, false, undefined, undefined, request),
        { requestId: line, query: name, line, column })
      assert.equal(await page.evaluate(() => view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)), name)
    }
    assert.deepEqual(await page.evaluate(() => [foldCount(), searchResults, changes]), [0, [[5, null], [6, null]], []])
  })

  await t.test('Rust workspace symbols exclude comments, literals, macro bodies, imports and calls', async () => {
    const text = [
      'use crate::read;', '// fn read() {}', '/* /* nested */ struct read; */',
      'const S: &str = "fn read() {}";', 'const RAW: &str = r#"fn read() {}"#;',
      'macro_rules! generate { () => { fn read() {} } }', 'fn main() { read(); }',
      'trait Reader { fn read(&self); }', 'impl Reader for Device { fn read(&self) {} }',
    ].join('\r')
    assert.deepEqual(await search(text, 'read', 'lib.rs'), { matches: [
      hit('read', 'method', 8, 19), hit('read', 'method', 9, 29),
    ], truncated: false })
    assert.deepEqual(await search(text, 'Reader', 'lib.rs'), { matches: [
      hit('Reader', 'trait', 8, 7),
    ], truncated: false })
  })

  await t.test('Rust workspace symbols respect match and UTF-8 selection limits', async () => {
    const text = Array.from({ length: 100 }, (_, i) => 'fn read' + i + '() {}').join('\n')
    const full = await search(text, 'read', 'lib.rs')
    assert.equal(full.matches.length, 100)
    assert.equal(full.truncated, false)
    assert.deepEqual(await search(text + '\nfn readMore() {}', 'read', 'lib.rs'), { ...full, truncated: true })
    const name = 'é'.repeat(64)
    assert.deepEqual(await search('fn ' + name + 'x() {}\nfn ' + name + '() {}', name, 'lib.rs'), {
      matches: [hit(name, 'function', 2, 4)], truncated: true,
    })
  })

  await t.test('workspace symbol caps distinguish exactly 100 hits and preserve later selectable names', async () => {
    const text = Array.from({ length: 100 }, (_, i) => 'const read' + i + ' = 1').join('\n')
    const full = await search(text, 'read')
    assert.equal(full.matches.length, 100)
    assert.equal(full.truncated, false)
    assert.deepEqual(full.matches.at(-1), hit('read99', 'constant', 100, 7))
    assert.deepEqual(await search(text + '\nconst readExtra = 2', 'read'), { ...full, truncated: true })
    const limit = 'é'.repeat(64)
    assert.deepEqual(await search('const ' + limit + 'x = 1\nconst ' + limit + ' = 2', limit), {
      matches: [hit(limit, 'constant', 2, 7)], truncated: true,
    })
  })
}
