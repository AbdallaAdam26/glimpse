import assert from 'node:assert/strict'

const strength = 'The loop waits before starting another iteration, so these awaits do not overlap.'
const tradeoff = 'Wait times can add up across iterations.'

function expected(line, call) {
  return [
    { kind: 'behavior', line, text: 'Awaits ' + call + ' in the for-of loop.' },
    { kind: 'strength', line, text: strength },
    { kind: 'tradeoff', line, text: tradeoff },
  ]
}

export async function loopAwaitChecks(t, page, { open, key }) {
  const current = () => page.evaluate(() => contexts.at(-1))

  await t.test('Folded TS for-of insights and digest cite the await line and refresh through edits and undo', async () => {
    const rows = ['async function run(items: Item[]) {', '  for (const item of items) {', '    await',
      '      work(item);', '  }', '}']
    const digest = await open(rows.join('\r\n'), 'run.ts', 2)
    const claims = expected(3, 'work(item)')
    assert.deepEqual((await current()).insights, claims)
    assert.deepEqual(digest.items[0].insights, claims.slice(1).map(claim => ({
      ...claim, offset: rows.join('\n').indexOf('await'),
    })))
    assert.equal(digest.partial, false)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    await page.evaluate(() => {
      jump({ line: 4, requestId: 41600 })
      const from = view.state.doc.toString().indexOf('work') + 4
      view.dispatch({ changes: { from, insert: '?.' } })
    })
    await page.waitForFunction(() => contexts.at(-1)?.revision === 1 && digests.at(-1)?.items[0] && !digests.at(-1).items[0].insights)
    assert.equal((await current()).insights, undefined)
    await key('ControlOrMeta+z')
    await page.waitForFunction(() => contexts.at(-1)?.revision === 2 && digests.at(-1)?.items[0]?.insights)
    assert.deepEqual((await current()).insights, claims)
    assert.deepEqual(await page.evaluate(() => digests.at(-1)), digest)
  })

  await t.test('JS for-of observations use the actual binding and avoid duplicate timing claims', async () => {
    await open('async function run(rows) {\n  for (let row of rows) await save(row);\n  for (let row of rows) await save(row);\n}', 'run.js')
    assert.deepEqual((await current()).insights, expected(2, 'save(row)'))
    await open('const run = async rows => { for (const value of rows) { await store(value) } }', 'arrow.js')
    assert.deepEqual((await current()).insights, expected(1, 'store(value)'))
  })

  await t.test('For-of timing skips indirect control, nested scopes, unsupported calls and incomplete evidence', async () => {
    const loop = 'for (const x of xs) await work(x);'
    const wrap = body => 'async function run(xs) { ' + body + ' }'
    for (const source of [
      ...['work?.(x)', 'api.work(x)', 'work(y)', 'work(x, y)', 'work(...x)', 'work(get(x))', 'work(x) && next()']
        .map(call => wrap('for (const x of xs) await ' + call)),
      ...['if (ok) ' + loop, 'try { ' + loop + ' } catch {}', 'return; ' + loop,
        'const inner = async () => { ' + loop + ' }', 'class C { async run() { ' + loop + ' } }',
        'for await (const x of xs) await work(x)', 'for (const x in xs) await work(x)',
        'for (const x of xs) { if (ok) await work(x) }', 'for (const x of xs) { await work(x); log() }',
        'for (const x of xs) { await work(x); await work(x) }', 'for (const { x } of xs) await work(x)',
        'for (const x of xs) { work(x); }', 'for (const x of xs) await work(',
        'const label = "' + loop + '"', loop + 'log();'.repeat(33)].map(wrap),
      'function run(xs) { ' + loop + ' }', 'async function* run(xs) { ' + loop + ' }',
      wrap('for (const x of xs) {' + ' '.repeat(512) + 'await work(x) }'),
      wrap('for (const x of x) await work(x)'),
      'async function run(' + ' '.repeat(321) + 'xs) { ' + loop + ' }',
      wrap(loop) + '\nfunction broken(',
    ]) {
      const digest = await open(source)
      const claims = [...((await current())?.insights ?? []), ...(digest?.items[0]?.insights ?? [])]
      assert.ok(!claims.some(c => c.text === strength || c.text === tradeoff || c.text.includes('for-of loop')), source)
    }
  })
}
