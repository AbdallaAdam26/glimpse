import assert from 'node:assert/strict'

export async function digestImportChecks(t, page, { open, key }) {
  await t.test('Digest preserves folded TS import statements, aliases and default bindings per function', async () => {
    const text = ['import read, {', '  parse as decode, unused', '} from "./data"',
      'import type { Input } from "./types"', 'function run(x: Input) {', '  decode(x)', '  return decode(read())', '}',
      'function other() { return read() }', 'function outer() { function inner() { return decode() } }'].join('\r\n')
    const digest = await open(text, 'main.ts', 2)
    const read = { specifier: './data', imported: 'default', local: 'read', line: 1 }
    const decode = { specifier: './data', imported: 'parse', local: 'decode', line: 1 }
    assert.deepEqual(digest.items.map(i => i.imports), [[decode, read], [read], undefined, [decode]])
    assert.equal(digest.partial, false)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 0])
  })

  await t.test('Digest mirrors verified Python and Rust imports on their declaration lines', async () => {
    for (const [path, text, specifier, local] of [
      ['pkg/start.py', '# 🌿\nfrom .helper import run as go\ndef start():\n    go()\n    return go()', '.helper', 'go'],
      ['src/main.rs', 'mod helper;\nuse self::helper::run;\nfn start() {\n    run();\n    run();\n}', 'self::helper', 'run'],
    ]) {
      const digest = await open(text, path, 2)
      const expected = [{ specifier, imported: 'run', local, line: 2 }]
      assert.deepEqual(digest.items[0].imports, expected)
      assert.deepEqual(await page.evaluate(() => {
        const from = view.state.doc.line(3).from
        select([[from, from]])
        return contexts.at(-1).imports
      }), expected)
    }
  })

  await t.test('Digest excludes shadowed, ambiguous and unsupported dependencies', async () => {
    for (const [path, text] of [
      ['main.ts', 'import { run } from "./a"; function start(run: Function) { run() }'],
      ['main.js', 'import { run } from "./a"; import { run } from "./b"; function start() { run() }'],
      ['main.js', 'import { run } from "pkg"; function start() { run() }'],
      ['main.py', 'from .helper import run\ndef start(run): return run()'],
      ['main.rs', 'mod helper; use self::helper::run; fn start(run: fn()) { run(); }'],
    ]) assert.equal((await open(text, path)).items[0].imports, undefined, text)
    const clipped = await open('import { run } from "./a"; function start() {' + 'run();'.repeat(33) + '}')
    assert.ok(clipped.partial)
    assert.equal(clipped.items[0].imports, undefined)
  })

  await t.test('Digest removes stale JS imports after unsaved shadowing and restores them on undo', async () => {
    const before = await open('import { run } from "./jobs"\nfunction start() { run() }', 'main.js')
    assert.deepEqual(before.items[0].imports, [{ specifier: './jobs', imported: 'run', local: 'run', line: 1 }])
    await page.evaluate(() => {
      view.focus()
      view.dispatch({ changes: { from: view.state.doc.toString().indexOf('()') + 1, insert: 'run' } })
    })
    await page.waitForFunction(() => digests.length > 1 && digests.at(-1)?.items[0] && !digests.at(-1).items[0].imports)
    await key('ControlOrMeta+z')
    await page.waitForFunction(() => digests.at(-1)?.items[0]?.imports)
    assert.deepEqual(await page.evaluate(() => digests.at(-1)), before)
  })

  await t.test('Digest filters duplicate imports and rejects conflicting, invalid or partial evidence', async () => {
    const text = 'import { run } from "./jobs"\nfunction start() { run() }'
    const digest = await open(text)
    const [first, ...invalid] = await page.evaluate(offset => {
      select([[offset, offset]])
      const block = contexts.at(-1)
      const [row] = block.imports
      const extract = (imports, extra) => digestImports(view.state.doc, { ...block, ...extra, imports }, offset)
      return [
        extract([row, { ...row }]),
        ...[{ line: 0 }, { line: 3 }, { line: 1.5 }, { imported: 'a'.repeat(129) },
          { local: 'a\u202eb' }, { specifier: './a\nb' }, { specifier: './' + 'x'.repeat(511) }]
          .map(change => extract([{ ...row, ...change }])),
        extract([row, { ...row, specifier: './other' }]), extract(Array(33).fill(row)),
        extract([row], { partial: true }), extract([row], { rangesPartial: true }),
        extract([row], { sourceRanges: [] }),
      ]
    }, digest.items[0].offset)
    assert.deepEqual(first, { imports: digest.items[0].imports, partial: false })
    for (const result of invalid) assert.deepEqual(result, { imports: [], partial: true })
  })

  await t.test('Digest caps import rows and discloses omissions', async () => {
    const names = Array.from({ length: 13 }, (_, i) => 'v' + i)
    const digest = await open('import { ' + names.join(', ') + ' } from "./values"\nfunction start() {\n' +
      names.map(name => '  use(' + name + ')').join('\n') + '\n}')
    assert.deepEqual(digest.items[0].imports.map(item => item.local), names.slice(0, 12))
    assert.equal(digest.partial, true)
  })
}
