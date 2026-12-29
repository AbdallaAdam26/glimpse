import assert from 'node:assert/strict'
import { flowColumnChecks } from './flowColumnChecks.mjs'
import { switchFlowChecks } from './switchFlowChecks.mjs'

export async function branchChecks(t, page, { mount, click }) {
  let key = 990
  const current = () => page.evaluate(() => contexts.at(-1))
  const flow = async () => (await current())?.branchFlow
  const open = (text, path = 'flow.ts', level = 4) => mount(text, path, ++key, false, level, true)
  const jump = line => page.evaluate(line => window.jump({ line, requestId: line }), line)

  await flowColumnChecks(t, { open, flow })
  await switchFlowChecks(t, page, { open, flow, click, jump })

  await t.test('folded guards preserve predicates, exact exits and mixed-newline evidence', async () => {
    await open('export function read(x: string | null) {\r\n' +
      '  if (!x) return null;\r' +
      '  if ( (x === "🌿") || x.length > 5 ) {\n' +
      '    throw new Error("bad");\r\n' +
      '  }\n  return lookup(x)\n}\nfunction next() { return false }', 'flow.ts', 2)
    const expected = {
      guards: [
        { condition: '!x', line: 2, exit: { kind: 'return', label: 'return null;', line: 2 } },
        { condition: '(x === "🌿") || x.length > 5', line: 3, exit: { kind: 'throw', label: 'throw new Error("bad");', line: 4 } },
      ],
      fallback: { kind: 'return', label: 'return lookup(x)', line: 6 },
    }
    assert.equal(await page.evaluate(() => foldCount()), 2)
    assert.deepEqual(await flow(), expected)
    await jump(4)
    assert.deepEqual(await flow(), expected)
    await jump(8)
    assert.equal(await flow(), undefined)
    await jump(2)
    assert.deepEqual(await flow(), expected)
  })

  await t.test('if/else, else-if and four ordered guards support arrows and methods', async () => {
    await open(['const pick = x => {', '  if (a) return;', '  if (b) { return 2 }',
      '  else if (c) throw bad;', '  else if (d) {', '    return 4', '  } else {',
      '    // no match', '    throw missing', '  }', '}'].join('\n'), 'choice.js')
    assert.deepEqual(await flow(), {
      guards: [
        { condition: 'a', line: 2, exit: { kind: 'return', label: 'return;', line: 2 } },
        { condition: 'b', line: 3, exit: { kind: 'return', label: 'return 2', line: 3 } },
        { condition: 'c', line: 4, exit: { kind: 'throw', label: 'throw bad;', line: 4 } },
        { condition: 'd', line: 5, exit: { kind: 'return', label: 'return 4', line: 6 } },
      ],
      fallback: { kind: 'throw', label: 'throw missing', line: 9 },
    })
    await open('class C {\n  render() { if ((this.ok)) return <A/>; else return <B/> }\n}', 'ui.tsx')
    await jump(2)
    assert.deepEqual(await flow(), {
      guards: [{ condition: '(this.ok)', line: 2, exit: { kind: 'return', label: 'return <A/>;', line: 2 } }],
      fallback: { kind: 'return', label: 'return <B/>', line: 2 },
    })
  })

  await t.test('branch diagrams omit unsupported, ambiguous, malformed and oversized shapes', async () => {
    for (const body of [
      'return x', 'if (x) return 1', 'if (x) log(); return 2', 'if (x) return 1; run(); return 2',
      'if (x) { log(); return 1 } return 2', 'if (x) { if (y) return 1 } return 2',
      'if (x) return 1; else { if (y) return 2; return 3 }',
      'if (x) return 1; else return 2; return 3', 'if (x) return 1; return 2; log()',
      'if (x) return 1; else if (y) return 2', 'if (x) return 1; else { log(); return 3 }',
      'if (x) return a ? b : c; return 2', 'if (x) return list.map(y => y); return 2',
      'if (test(() => x)) return 1; return 2', 'if (x = y) return 1; return 2',
      'if (x) throw\nerr; return 2', 'if (x) return\nfoo(); return 2', 'if () return 1; return 2',
      'if (x) return 1;'.repeat(5) + 'return 2', 'if (' + 'x'.repeat(110) + ') return 1; return 2',
      'if (x) return 1; return "' + 'a'.repeat(120) + '"', 'if (x) return 1;' + ' '.repeat(4096) + 'return 2',
    ]) {
      await open('function f(x) { ' + body + ' }')
      assert.equal(await flow(), undefined, body.slice(0, 120))
    }
    await open('function f(x) { if (x) return 1; return 2 }\nfunction broken(')
    assert.equal(await flow(), undefined)
  })

  await t.test('edits, undo and redo invalidate branch evidence and refresh source lines', async () => {
    const source = 'function f(x) {\n if (x) return 1\n return 0\n}'
    await open(source)
    const initial = await flow()
    assert.equal(initial.guards[0].line, 2)
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.line(2).from, insert: ' log()\n' } }))
    assert.equal(await flow(), undefined)
    await click('Undo')
    assert.deepEqual(await flow(), initial)
    await click('Redo')
    assert.equal(await flow(), undefined)
    await page.evaluate(() => {
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'function f(x) {if(x) return' }, selection: { anchor: 0 } })
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'function f(x) {\n\n if (!x) throw err\n return x\n}' } })
    })
    assert.equal((await current()).revision, 5)
    assert.deepEqual(await flow(), {
      guards: [{ condition: '!x', line: 3, exit: { kind: 'throw', label: 'throw err', line: 3 } }],
      fallback: { kind: 'return', label: 'return x', line: 4 },
    })
  })
}
