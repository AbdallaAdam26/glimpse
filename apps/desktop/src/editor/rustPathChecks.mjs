import assert from 'node:assert/strict'

export async function rustPathChecks(t, page, { open, node, edge }) {
  const path = '/project/src/lib.RS'
  const root = 'fn run() { read(); }'
  const read = 'fn read() { leaf(); }'
  const leaf = 'fn leaf() {}'

  await t.test('Rust paths preserve folded CRLF sites, shared targets, cycles and the two-hop limit', async () => {
    const graph = await open([
      'pub fn run() {', '    café(); café();', '    next();', '    café();', '}',
      'fn café() {', '    leaf();', '}', 'fn next() { leaf(); run(); }',
      'fn leaf() { deeper(); }', 'fn deeper() {}',
    ], path)
    assert.deepEqual(graph, {
      nodes: [node('run', 1), node('café', 6), node('next', 9), node('leaf', 10)],
      edges: [edge(1, 6, 2), edge(1, 9, 3), edge(1, 6, 4), edge(6, 10, 7), edge(9, 10, 9), edge(9, 1, 9)],
      truncated: false,
    })
    assert.ok(await page.evaluate(() => foldCount() > 0 && !changes.length))
    assert.deepEqual(await open(['fn again() { again(); }'], path), {
      nodes: [node('again', 1)], edges: [edge(1, 1, 1)], truncated: false,
    })
  })

  await t.test('Rust paths require unique declaration lines and conservative direct bindings on both hops', async () => {
    for (const lines of [
      [root + ' fn other() {}', read], [root, read + ' fn other() {}'],
      [root, read, 'fn r#read() {}'], [root, '#[cfg(test)]', read], [root, read, 'fn broken('],
      [root, read, 'use crate::other::*;'], [root, 'fn read() { generate!(); }'],
      ['fn run(read: fn()) { read(); }', read], ['fn run() { let f = || read(); }', read],
      ['fn run() { obj.read(); mod_a::read(); (read)(); }', read],
      [root, 'impl A { fn read() {} }'], [root, 'mod inner { fn read() {} }'],
    ]) assert.equal(await open(lines, path, 1, 4), null, lines.join(' '))
    assert.equal(await open(['impl A {', '    fn run() { read(); }', '}', read], path, 2), null)
    assert.deepEqual(await open([root, 'fn read() { let leaf = other; leaf(); }', leaf], path), {
      nodes: [node('run', 1), node('read', 2)], edges: [edge(1, 2, 1)], truncated: false,
    })
    assert.deepEqual(await open([root, read, leaf + ' fn other() {}'], path), {
      nodes: [node('run', 1), node('read', 2)], edges: [edge(1, 2, 1)], truncated: true,
    })
  })

  await t.test('Rust paths invalidate stale second hops, wrong paths and tampered targets through edits and undo', async () => {
    const lines = [root, read, leaf, 'fn last() {}']
    const original = await open(lines, path, 1, 4)
    assert.deepEqual(original.edges, [edge(1, 2, 1), edge(2, 3, 2)])
    const [stale, cloned, wrongFile, wrongTarget, fresh] = await page.evaluate(() => {
      const before = contexts.at(-1)
      const from = view.state.doc.toString().indexOf('leaf')
      view.dispatch({ changes: { from, to: from + 4, insert: 'last' } })
      const text = view.state.doc.toString()
      const block = contexts.at(-1)
      const fact = block.facts[0]
      const changed = graph(text, block)
      const wrong = graph(text, block, 'other.rs')
      fact.targetLine = 3
      const forged = graph(text, block)
      fact.targetLine = 2
      return [graph(text), graph(text, { ...before }), wrong, forged, changed]
    })
    assert.deepEqual([stale, cloned, wrongFile, wrongTarget], [null, null, null, null])
    assert.deepEqual(fresh.edges, [edge(1, 2, 1), edge(2, 4, 2)])
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    assert.deepEqual(await page.evaluate(() => graph(view.state.doc.toString(), contexts.at(-1))), original)
  })

  await t.test('Rust paths bound nodes and edges and signal partial evidence separately from incomplete trees', async () => {
    const names = Array.from({ length: 8 }, (_, i) => 'work' + i)
    const wide = await open(['fn run() {', ...names.map(name => name + '();'), '}',
      ...names.map(name => 'fn ' + name + '() {}')], path)
    assert.equal(wide.nodes.length, 8)
    assert.equal(wide.edges.length, 7)
    assert.ok(wide.truncated && wide.edges.every(link => wide.nodes.some(item => item.line === link.to)))
    for (const count of [12, 13]) {
      const graph = await open(['fn run() {', ...Array(count).fill('    read();'), '}', 'fn read() {}'], path)
      assert.equal(graph.edges.length, 12)
      assert.equal(graph.truncated, count > 12)
    }
    const partial = await open([root, 'fn read() { ' + 'leaf();'.repeat(33) + ' }', leaf], path)
    assert.deepEqual(partial.edges, [edge(1, 2, 1), edge(2, 3, 2)])
    assert.equal(partial.truncated, true)
    assert.equal(await open([root, read, '//' + 'x'.repeat(128000)], path, 1, 4), null)
  })
}
