import assert from 'node:assert/strict'

export async function flowColumnChecks(t, { open, flow }) {
  const padding = ' '.repeat(170)
  const decoy = '/* 🌿 ready return yes; throw err; yes no ' + padding + '*/ '

  await t.test('Long JS guards and Rust tails cite syntax after comment and string decoys', async () => {
    for (const [path, row, fallback] of [
      ['pick.js', 'function pick() { ' + decoy + 'if ( ready ) { return yes; } throw err; }', 'throw err;'],
      ['pick.rs', 'fn pick() { ' + decoy + 'if ready { return yes; } no }', 'no'],
    ]) {
      await open(row, path)
      const result = await flow()
      const guard = result.guards[0]
      assert.equal(guard.column, row.lastIndexOf('ready'))
      assert.equal(guard.exit.column, row.lastIndexOf('return yes;'))
      assert.equal(result.fallback.column, row.lastIndexOf(fallback))
    }
    const row = '  if (x) return "🌿 ready return yes; throw err;";' + padding + 'if (ready) return yes; throw err;'
    await open('function pick() {\r\n' + row + '\r\n}', 'pick.ts', 2)
    const result = await flow()
    assert.equal(result.guards[1].column, row.lastIndexOf('ready'))
    assert.equal(result.guards[1].exit.column, row.lastIndexOf('return yes;'))
    assert.equal(result.fallback.column, row.lastIndexOf('throw err;'))
  })

  await t.test('TS and Python conditional expressions cite each operand after Unicode decoys', async () => {
    for (const [path, row] of [
      ['pick.ts', 'const pick = () => ' + decoy + 'ready ? yes : no'],
      ['pick.py', 'def pick(label="🌿 ready yes no"):' + padding + 'return yes if ready else no'],
    ]) {
      await open(row, path)
      const result = await flow()
      assert.equal(result.form, 'conditional')
      assert.equal(result.guards[0].column, row.lastIndexOf('ready'))
      assert.equal(result.guards[0].exit.column, row.lastIndexOf('yes'))
      assert.equal(result.fallback.column, row.lastIndexOf('no'))
    }
  })

  await t.test('Python guard and exit columns depend on individual lines exceeding 160 units', async () => {
    const row = '    if ready: return yes # 🌿'.padEnd(160, 'x')
    const fallback = '    ' + padding + 'raise Missing'
    for (const first of [row, row + 'x']) {
      await open(['def pick():', first, '    else:' + fallback].join('\r\n'), 'pick.py')
      const result = await flow()
      const guard = result.guards[0]
      if (first.length === 160) {
        assert.ok(!('column' in guard))
        assert.ok(!('column' in guard.exit))
      } else {
        assert.equal(guard.column, first.indexOf('ready'))
        assert.equal(guard.exit.column, first.indexOf('return'))
      }
      assert.equal(result.fallback.column, ('    else:' + fallback).indexOf('raise'))
    }
  })
}
