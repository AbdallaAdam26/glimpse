import assert from 'node:assert/strict'

const combined = 'Promise.all fulfills with an array of values in input order.'
const rejection = 'If any input rejects, the combined promise rejects.'
const expression = 'Promise.all([one(), two()])'
const expected = line => [
  { kind: 'behavior', line, text: combined },
  { kind: 'tradeoff', line, text: rejection },
]

export async function promiseAllChecks(t, page, { open, at, current }) {
  await t.test('Promise.all links combined values and rejection to the folded call without duplicate descriptions', async () => {
    const block = await open([
      'async function read(id: string) {', '  const [a, b] = await', '    Promise.all([',
      '      first(id),', '      second(id),', '    ])', '  return a + b', '}',
    ].join('\r\n'), 2)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(block.insights, expected(3))
    for (const source of [
      'function read() { return ' + expression + ' }',
      'const read = () => ' + expression,
      'async function read() { return await ' + expression + ' }',
      'async function read() { await ' + expression + '; await ' + expression + ' }',
    ]) {
      const result = await open(source, 4, 'sample.js')
      assert.deepEqual(result.insights.filter(item => item.text.includes('Promise.all fulfills') ||
        item.text.includes('combined promise')), expected(1))
      assert.doesNotMatch(JSON.stringify(result.insights), /cancel|parallel|independent|simultaneous/i)
    }
  })

  await t.test('local catch covers awaited rejection but not a returned promise or a call in the handler', async () => {
    const block = await open([
      'async function caught() { try { return await ' + expression + ' } catch { return [] } }',
      'async function returned() { try { return ' + expression + ' } catch { return [] } }',
      'async function handler() { try { work() } catch { return await ' + expression + ' } }',
      'async function cleanup() { try { await ' + expression + ' } finally { done() } }',
    ].join('\n'))
    assert.deepEqual(block.insights, expected(1).slice(0, 1))
    for (const line of [2, 3, 4]) assert.deepEqual((await at(line)).insights, expected(line))
    const mixed = await open('async function run() {\n  try { await ' + expression +
      ' } catch { recover() }\n  return ' + expression + '\n}')
    assert.deepEqual(mixed.insights, expected(3))
  })

  function absent(block, source) {
    assert.ok(!block?.insights?.some(item => item.text === combined || item.text === rejection), source)
  }

  await t.test('Promise.all global semantics require an unshadowed and unmodified binding', async () => {
    for (const before of [
      'import Promise from "./lib"', 'const Promise = other', 'class Promise {}', 'const {Promise} = lib',
      'Promise.all = other', 'globalThis.Promise = custom', 'window["Promise"].all = other',
      '(Promise).all = other', 'globalThis /* local */.Promise.all = other',
    ]) {
      await open(before + '\nfunction read() { return ' + expression + ' }')
      const block = await at(2)
      assert.equal(block.name, 'read')
      absent(block, before)
    }
    for (const source of [
      'function read(Promise) { return ' + expression + ' }',
      'function read() { return ' + expression + '; var Promise }',
      'function read() { try { load() } catch (Promise) { return ' + expression + ' } }',
    ]) absent(await open(source), source)
  })

  await t.test('indirect, optional, malformed and nested calls provide no Promise.all semantics', async () => {
    for (const value of [
      'Promise.all(list)', 'Promise.all([one()])', 'Promise.all([one(), b])', 'Promise.all([one(),, two()])',
      'Promise.all([one(), ...two()])', 'Promise.all([one(), obj.two()])', 'Promise.all([one(), two?.()])',
      'Promise.all([one(), two()], extra)', 'Promise.all?.([one(), two()])', 'Promise?.all([one(), two()])',
      'Promise.all([one(), two()]).catch(recover)', 'wrapper(' + expression + ')', 'other.' + expression,
      'Promise.all([one(), two(])', '"' + expression + '"', '() => ' + expression,
    ]) absent(await open('function read() { return ' + value + ' }'), value)
    for (const body of ['function nested() { return ' + expression + ' }', '/* ' + expression + ' */',
      expression, 'const result = ' + expression, 'return 1; return ' + expression]) {
      absent(await open('function read() { ' + body + ' }'), body)
    }
  })

  await t.test('unsaved Promise replacement clears global semantics and undo restores them', async () => {
    const block = await open('function read() { return ' + expression + ' }')
    assert.deepEqual(block.insights, expected(1))
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.length, insert: '\nPromise.all = other' } }))
    absent(await current(), 'reassigned')
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    assert.deepEqual((await current()).insights, expected(1))
  })
}
