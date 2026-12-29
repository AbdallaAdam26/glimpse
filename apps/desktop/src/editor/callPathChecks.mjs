import assert from 'node:assert/strict'
import { rustPathChecks } from './rustPathChecks.mjs'

export async function callPathChecks(t, page, mount) {
  let id = 3900
  async function open(lines, path = 'source.ts', line = 1, level = 2) {
    const text = lines.join('\r\n')
    await mount(text, path, ++id, false, level, true)
    return page.evaluate(({ text, path, line }) => {
      const pos = view.state.doc.line(line).from
      select([[pos, pos]])
      const block = contexts.at(-1)
      if (!block) throw Error('No active function at line ' + line)
      window.graph = (current = text, target = block, file = path) => callPath(file, current, target)
      return graph()
    }, { text, path, line })
  }
  const node = (name, line, text, citation = line) => ({
    name, line, ...(text && { summary: { text, line: citation } }),
  })
  const edge = (from, to, line) => ({ from, to, line })

  await rustPathChecks(t, page, { open, node, edge })

  await t.test('folded call paths keep exact sites, shared callees and cycles within two hops', async () => {
    const graph = await open([
      'export function root() {', '  first(); first()', '  second()', '  first()', '}',
      'const first = () => leaf()', 'function second() { leaf(); root() }',
      'function leaf() { deeper() }', 'function deeper() {}',
    ])
    assert.deepEqual(graph, {
      nodes: [node('root', 1), node('first', 6, 'Returns the result of leaf.'),
        node('second', 7), node('leaf', 8, 'Calls deeper.')],
      edges: [edge(1, 6, 2), edge(1, 7, 3), edge(1, 6, 4), edge(6, 8, 6), edge(7, 8, 7), edge(7, 1, 7)],
      truncated: false,
    })
    assert.ok(await page.evaluate(() => foldCount() > 0 && !changes.length))
    assert.deepEqual(await open(['function loop() { loop() }'], 'loop.js'),
      { nodes: [node('loop', 1, 'Calls loop.')], edges: [edge(1, 1, 1)], truncated: false })
  })

  await t.test('JSX and TSX paths skip nested callbacks, imports, member calls and shadowed second hops', async () => {
    for (const path of ['ui.jsx', 'ui.tsx']) {
      assert.deepEqual(await open([
        'import { other } from "./other"', 'export const Card = () => {', '  const cb = () => leaf()',
        '  other(); obj.leaf()', '  return <span>{value()}</span>', '}',
        'function value(leaf) { return leaf() }', 'function leaf() {}',
      ], path, 2), { nodes: [node('Card', 2), node('value', 7, 'Returns the result of leaf.')], edges: [edge(2, 7, 5)], truncated: false })
    }
  })

  await t.test('Python paths follow named methods to direct definitions with Unicode, recursion and shadowing', async () => {
    const lines = ['class Service:', '    def run(self):', '        def inner(): hidden()', '        return lire()',
      'def lire():', '    return 終了()', 'def 終了(): return 1', 'def hidden(): pass']
    assert.deepEqual(await open(lines, 'service.py', 2), {
      nodes: [node('run', 2), node('lire', 5, 'Returns the result of 終了.', 6), node('終了', 7)],
      edges: [edge(2, 5, 4), edge(5, 7, 6)], truncated: false,
    })
    assert.deepEqual(await open(['def run(): return run()'], 'loop.py'),
      { nodes: [node('run', 1, 'Returns the result of run.')], edges: [edge(1, 1, 1)], truncated: false })
    assert.equal(await open(lines, 'service.pyi', 2), null)
    for (const bad of ['def run(read): return read()', 'def run(): return self.read()', 'def run(): return alias()']) {
      assert.equal(await open([bad, 'def read(): pass', 'alias = read'], 'm.py'), null)
    }
    for (const extra of ['@trace', 'def read(): pass', 'read = other', 'from ext import *', 'broken = (']) {
      assert.equal(await open(['def run(): return read()', extra, 'def read(): pass'], 'm.py'), null)
    }
  })

  await t.test('Call path summaries use each displayed declaration and its own source line across two hops', async () => {
    for (const [path, lines, literal] of [
      ['read.ts', ['function run() { return read() }', 'function read() {', '  return leaf()', '}',
        'function leaf() {', '  return true', '}'], 'true'],
      ['read.py', ['def run(): return read()', 'def read():', '    return leaf()', '',
        'def leaf():', '    return value'], 'value'],
      ['lib.rs', ['fn run() -> bool { read() }', 'fn read() -> bool {', '    leaf()', '}',
        'fn leaf() -> bool {', '    true', '}'], 'true'],
    ]) {
      const result = await open(lines, path)
      assert.deepEqual(result, {
        nodes: [node('run', 1, 'Returns the result of read.'), node('read', 2, 'Returns the result of leaf.', 3),
          node('leaf', 5, 'Returns ' + literal + '.', 6)],
        edges: [edge(1, 2, 1), edge(2, 5, 3)], truncated: false,
      }, path)
      assert.deepEqual(await page.evaluate(() => {
        contexts.at(-1).summary = { text: 'Unverified', line: 1 }
        return graph()
      }), result)
    }
  })

  await t.test('Call path keeps a partial target and its sites without offering a summary', async () => {
    const result = await open(['function run(){ read() }', '/**' + 'x'.repeat(805) + '*/',
      'function read(){ return leaf() }', 'function leaf(){ return value }'], 'partial.js')
    assert.deepEqual(result.nodes[1], node('read', 3))
    assert.deepEqual(result.nodes[2], node('leaf', 4, 'Returns value.'))
    assert.deepEqual(result.edges, [edge(1, 3, 1), edge(3, 4, 3)])
  })

  await t.test('call paths omit ambiguous declaration lines, duplicates, writes and malformed modules', async () => {
    for (const lines of [
      ['function run(){ read() } function read(){}'],
      ['function run(){ read() }', 'function read(){} function other(){}'],
      ['function run(){ read() }', 'const read = () => 1, x = 2; function other(){}'],
      ['function ' + 'r'.repeat(101) + '(){ read() }', 'function read(){}'],
      ['function run(){ read() }', 'function read(){}', 'function read(){}'],
      ['function run(){ read() }', 'function read(){}', 'read = external'],
      ['function run(){ read() }', 'function read(){}', 'function broken('],
      ['function run(){ const read = local; read() }', 'function read(){}'],
      ['function run(){ read() }', 'function read(){}', '//' + 'a'.repeat(256000)],
    ]) assert.equal(await open(lines, 'm.js', 1, 4), null)
  })

  await t.test('call paths invalidate same-length stale snapshots and rebind on edits and undo', async () => {
    const lines = ['function run(){ step() }', 'function step(){ next() }', 'function next(){}', 'function last(){}']
    const original = await open(lines, 'edit.ts', 1, 4)
    assert.deepEqual(original.nodes[1], node('step', 2, 'Calls next.'))
    assert.deepEqual(original.edges, [edge(1, 2, 1), edge(2, 3, 2)])
    const changed = await page.evaluate(() => {
      const pos = view.state.doc.toString().indexOf('next')
      view.dispatch({ changes: { from: pos, to: pos + 4, insert: 'last' } })
      const text = view.state.doc.toString()
      const block = contexts.at(-1)
      return [graph(text), graph(text, block), graph(text, { ...block, facts: [] }), graph(text, block, 'other.ts')]
    })
    assert.equal(changed[0], null)
    assert.deepEqual(changed[1].nodes[1], node('step', 2, 'Calls last.'))
    assert.deepEqual(changed[1].edges, [edge(1, 2, 1), edge(2, 4, 2)])
    assert.deepEqual(changed.slice(2), [null, null])
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    assert.deepEqual(await page.evaluate(() => graph(view.state.doc.toString(), contexts.at(-1))), original)
  })

  await t.test('call paths truncate at eight nodes or twelve distinct edges without dangling targets', async () => {
    const names = Array.from({ length: 8 }, (_, i) => 'item' + i)
    const wide = await open(['function run(){', ...names.map(name => name + '()'), '}',
      ...names.map(name => 'function ' + name + '(){}')])
    assert.equal(wide.nodes.length, 8)
    assert.equal(wide.edges.length, 7)
    assert.equal(wide.truncated, true)
    assert.ok(wide.edges.every(link => wide.nodes.some(item => item.line === link.to)))
    for (const count of [12, 13]) {
      const repeated = await open(['def run():', ...Array(count).fill('    step()'), 'def step(): pass'], 'caps.py')
      assert.equal(repeated.edges.length, 12)
      assert.equal(repeated.truncated, count > 12)
      assert.deepEqual(repeated.edges.at(-1), edge(1, count + 2, 13))
    }
  })
}
