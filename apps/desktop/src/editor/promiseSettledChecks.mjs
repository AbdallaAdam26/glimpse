import assert from 'node:assert/strict'

const expression = 'Promise.allSettled([first(), second()])'
const claims = line => [
  { kind: 'behavior', line, text: 'Promise.allSettled reports each outcome in input order. A synchronous throw while building the array prevents the call.' },
  { kind: 'strength', line, text: 'Fulfilled values and rejection reasons are available together.' },
  { kind: 'tradeoff', line, text: 'Even after a rejection, Promise.allSettled waits for the slowest input to settle.' },
]

export async function promiseSettledChecks(t, page, { open, key }) {
  const current = () => page.evaluate(() => contexts.at(-1))

  await t.test('Promise.allSettled cites the folded TS call in Context and Browse, including inside try', async () => {
    const rows = ['async function read() {', '  try {', '    return await', '      ' + expression,
      '  } catch { return [] }', '}']
    const digest = await open(rows.join('\r\n'), 'read.ts', 2)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual((await current()).insights, claims(4))
    const offset = rows.join('\n').indexOf('Promise')
    assert.deepEqual(digest.items[0].insights, claims(4).slice(1).map(row => ({ ...row, offset })))
  })

  await t.test('Promise.allSettled refreshes both views on an unsaved method change and undo', async () => {
    const before = await open('const read = () => ' + expression, 'read.js')
    assert.deepEqual((await current()).insights, claims(1))
    await page.evaluate(() => {
      view.focus()
      const from = view.state.doc.toString().indexOf('Settled')
      view.dispatch({ changes: { from, to: from + 7 } })
    })
    await page.waitForFunction(() => digests.at(-1)?.items[0]?.insights?.length === 1)
    assert.deepEqual((await current()).insights.map(row => row.text), [
      'Promise.all fulfills with an array of values in input order.',
      'If any input rejects, the combined promise rejects.',
    ])
    await key('ControlOrMeta+z')
    await page.waitForFunction(() => digests.at(-1)?.items[0]?.insights?.length === 2)
    assert.deepEqual((await current()).insights, claims(1))
    assert.deepEqual(await page.evaluate(() => digests.at(-1)), before)
  })

  await t.test('Promise.allSettled keeps its first citation alongside the original Promise.all evidence', async () => {
    await open(['async function read() {', '  await Promise.all([first(), second()])',
      '  await ' + expression, '  return ' + expression, '}'].join('\n'))
    const { insights } = await current()
    assert.deepEqual(insights.slice(0, 2), [
      { kind: 'behavior', line: 2, text: 'Promise.all fulfills with an array of values in input order.' },
      { kind: 'tradeoff', line: 2, text: 'If any input rejects, the combined promise rejects.' },
    ])
    assert.deepEqual(insights.filter(row => claims(3).some(item => item.text === row.text)), claims(3))
  })

  await t.test('Promise.allSettled skips uncertain bindings, incomplete arrays and indirect calls', async () => {
    for (const source of [
      'function read() { return Promise.allSettled([' + 'first(),'.repeat(34) + ']) }',
      'function read(Promise) { return ' + expression + ' }',
      'function read() { return ' + expression + ' }\nimport Promise from "./local"',
      'function read() { return ' + expression + ' }\nPromise.allSettled = custom',
      'function read() { return ' + expression + ' }\nglobalThis.Promise = custom',
      ...['() => ' + expression, 'wrap(' + expression + ')', expression + '.then(done)',
        'Promise.allSettled?.([first(), second()])', 'Promise.allSettled([first(),, second()])',
        'Promise.allSettled([first(), second(])', 'Promise.allSettled([one()])',
        'Promise.allSettled([first(), obj.second()])', 'Promise.allSettled([first(), ...more])',
      ].map(value => 'function read() { return ' + value + ' }'),
    ]) {
      const digest = await open(source)
      assert.ok(!(await current())?.insights?.some(row => claims(1).some(item => item.text === row.text)), source)
      assert.equal(digest?.items[0]?.insights, undefined, source)
    }
  })
}
