import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  bundle: true, write: false, format: 'esm', platform: 'browser',
  stdin: { resolveDir: join(import.meta.dirname, '../src'), loader: 'ts', contents: `
    export * from './tools/protocol'
    export { Client } from './tools/client'
    export { placesIn, quote, runFile, tasksIn } from './shell/tasks'
    export { replaceMatches } from './shell/matches'
    export { openers } from './code/sticky'
    export { ago } from './code/changes'` },
})
const app = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'))
const range = (line, from, to, last = line) => ({ start: { line, character: from }, end: { line: last, character: to } })

test('Addresses go there and back', () => {
  for (const path of ['/work/a b/ü#?.ts', '/work/100%/x.ts']) assert.equal(app.toPath(app.toUri(path)), path)
  const long = '\\\\?\\C:\\work\\a.ts'
  assert.equal(app.toUri(long), 'file:///C%3A/work/a.ts')
  assert.equal(app.toPath(app.toUri(long)), long)
  assert.equal(app.toPath('file:///c%3A/work/a.ts'), long)
  assert.equal(app.toPath('untitled:1'), '')
})

test('Edits land where they were meant, whatever the line endings', () => {
  for (const end of ['\n', '\r\n', '\r']) {
    const text = ['one', 'two', ''].join(end)
    assert.equal(app.applyEdits(text, [{ range: range(1, 0, 3), newText: '2' }, { range: range(0, 0, 0), newText: 'zero ' }]), ['zero one', '2', ''].join(end))
    assert.equal(app.applyEdits(text, [{ range: range(0, 99, 99), newText: '!' }]), ['one!', 'two', ''].join(end))
  }
  assert.equal(app.applyEdits('ab', [{ range: range(0, 1, 1), newText: '1' }, { range: range(0, 1, 1), newText: '2' }]), 'a12b')
  assert.throws(() => app.applyEdits('abcd', [{ range: range(0, 0, 3), newText: '' }, { range: range(0, 2, 4), newText: '' }]))
})

test('The difference between two texts always turns one into the other', () => {
  const texts = ['', 'a', 'aa', 'aba', 'a\r\nb', 'a\nb', 'a\r\n\r\nb', '😀', '😁x', 'x😀', 'aaab', 'baaa']
  for (const before of texts) for (const after of texts) {
    const { from, to, text } = app.difference(before, after)
    assert.equal(before.slice(0, from) + text + before.slice(to), after)
    for (const part of [text, before.slice(from, to)]) assert.ok(part.isWellFormed(), JSON.stringify([before, after]))
  }
})

test('A change that moves files is refused', () => {
  const edits = [{ range: range(0, 0, 0), newText: 'x' }]
  assert.equal(app.editsByFile({ documentChanges: [{ kind: 'delete' }] }), undefined)
  assert.equal(app.editsByFile({ changes: { 'untitled:1': edits } }), undefined)
  assert.deepEqual([...app.editsByFile({ documentChanges: [{ textDocument: { uri: 'file:///a' }, edits }] })], [['/a', edits]])
})

test('Documentation becomes code and plain words', () => {
  assert.deepEqual(app.readMarkup({ kind: 'markdown', value: '```ts\nlet a = 1\n```\n---\n**Bold** [link](http://x) <b>tag</b> `code`' }),
    [{ code: 'let a = 1' }, { text: 'Bold link tag `code`' }])
  assert.deepEqual(app.readMarkup({ kind: 'plaintext', value: '**as is**' }), [{ text: '**as is**' }])
  assert.deepEqual(app.readMarkup(null), [])
})

test('Snippets keep their stops', () => {
  assert.equal(app.readSnippet('for ($1 of ${2:list}) { $0 }'), 'for (${1} of ${2:list}) { ${0} }')
  assert.equal(app.readSnippet('${1|one,two|}'), '${1:one}')
  assert.equal(app.readSnippet('cost \\$5'), 'cost $5')
})

test('A client greets, syncs small changes and answers questions', async () => {
  const sent = []
  const seen = []
  const client = new app.Client('/work', { send: text => sent.push(JSON.parse(text)), onProblems: (...all) => seen.push(all), onEdit: async () => true, onRefresh() {} })
  const say = message => client.receive(JSON.stringify(message))
  assert.equal(sent[0].method, 'initialize')
  say({ id: sent[0].id, result: { capabilities: { textDocumentSync: 2, hoverProvider: true } } })
  await client.ready
  client.sync('file:///work/a.ts', 'typescript', 'one\ntwo')
  client.sync('file:///work/a.ts', 'typescript', 'one\ntwo')
  client.sync('file:///work/a.ts', 'typescript', 'one\nt2o')
  assert.deepEqual(sent.at(-1).params.contentChanges, [{ range: range(1, 1, 2), text: '2' }])
  assert.equal(sent.filter(({ method }) => method === 'textDocument/didChange').length, 1)
  const edit = version => ({ documentChanges: [{ textDocument: { uri: 'file:///work/a.ts', version }, edits: [] }] })
  assert.deepEqual([1, 2, null].map(version => client.fits(edit(version))), [false, true, true])
  const known = client.seen()
  client.sync('file:///work/a.ts', 'typescript', 'new')
  assert.equal(known.get('file:///work/a.ts'), 'one\nt2o', 'what was known stays as it was')
  say({ id: 'q', method: 'workspace/configuration', params: { items: [{}, {}] } })
  say({ id: 9, method: 'workspace/applyEdit', params: { edit: {} } })
  say({ id: 10, method: 'custom/thing' })
  await new Promise(resolve => setTimeout(resolve))
  const said = Object.fromEntries(sent.slice(-3).map(({ id, result, error }) => [id, result ?? error.code]))
  assert.deepEqual(said, { q: [null, null], 9: { applied: true }, 10: -32601 })
  const asked = client.request('textDocument/hover', {})
  client.close()
  await assert.rejects(asked, /stopped/)
  client.receive('not json')
})

test('Tasks come from what the project keeps', () => {
  const files = new Map([['package.json', '{"scripts":{"dev":"vite","a b":"x","--help":"y"}}'], ['Makefile', 'X := 1\nbuild: a\n\tcc\n.PHONY: build\n']])
  const tasks = app.tasksIn(files, path => path === 'pnpm-lock.yaml').map(({ command }) => command)
  assert.deepEqual(tasks, ['pnpm run dev', "pnpm run 'a b'", 'pnpm install', 'make build'])
  assert.deepEqual(app.tasksIn(new Map([['package.json', 'not json']]), () => false).map(({ command }) => command), ['npm install'])
  assert.equal(app.runFile("a'; rm -rf x.py").command, "python3 'a'\\''; rm -rf x.py'")
  assert.equal(app.runFile('-c.py').command, 'python3 ./-c.py')
  assert.equal(app.runFile('notes.md'), undefined)
})

test('Output that names a place leads there', () => {
  const places = text => app.placesIn(text).map(({ path, line, column }) => [path, line, column])
  assert.deepEqual(places('src/a.ts:12:3 - error'), [['src/a.ts', 12, 3]])
  assert.deepEqual(places('src/a.ts(4,7): error TS1'), [['src/a.ts', 4, 7]])
  assert.deepEqual(places('  File "/w/b.py", line 9, in go'), [['/w/b.py', 9, undefined]])
  assert.deepEqual(places(' --> src/main.rs:2:5'), [['src/main.rs', 2, 5]])
  assert.deepEqual(places('at go (file:///w/x.mjs:1:2)'), [['/w/x.mjs', 1, 2]])
  assert.deepEqual(places('took 3.5s, 12:30:01'), [])
  const long = 'a/'.repeat(4000) + ' '
  const start = performance.now()
  places(long)
  assert.ok(performance.now() - start < 500, 'long output stays quick')
})

test('Replacing only touches lines that are still the same', () => {
  const match = (line, from, text) => ({ line, from, to: from + 1, text, replacement: 'XY' })
  assert.equal(app.replaceMatches('a a\r\nb\na', [match(1, 0, 'a a'), match(1, 2, 'a a'), match(3, 0, 'a')]), 'XY XY\r\nb\nXY')
  assert.equal(app.replaceMatches('a\rb\n\na', [match(1, 0, 'a\rb'), match(3, 0, 'a')]), 'XY\rb\n\nXY')
  assert.throws(() => app.replaceMatches('b', [match(1, 0, 'a')]), /changed since/)
  assert.throws(() => app.replaceMatches('a', [match(5, 0, 'a')]), /changed since/)
})

test('Headings are the lines that open what a line is inside', () => {
  const rows = ['class A {', '  go() {', '    if (x) {', '      y', '    }', '', '    z', '  }', '}']
  const at = line => app.openers(row => rows[row - 1], line)
  assert.deepEqual(at(4), [1, 2, 3])
  assert.deepEqual(at(7), [1, 2])
  assert.deepEqual(at(6), [1, 2])
  assert.deepEqual(at(1), [])
  const python = ['class A:', '    def go(self):', '        # note', '        return 1']
  assert.deepEqual(app.openers(row => python[row - 1], 4), [1, 2])
})

test('Times are said plainly', () => {
  assert.equal(app.ago(0, 30), 'just now')
  assert.equal(app.ago(0, 86_400), 'yesterday')
  assert.equal(app.ago(0, 3 * 604_800), '3 weeks ago')
})
