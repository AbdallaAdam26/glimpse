import assert from 'node:assert/strict'

export async function restoreChecks(t, page, { mount, sample, selection, key }) {
  let id = 0
  const restore = (expected, text, requestId = ++id) =>
    page.evaluate(request => window.jump(undefined, false, undefined, request), { expected, text, requestId })
  const act = action => page.evaluate(command => window.jump(undefined, false, command), { action, requestId: ++id })
  const changes = () => page.evaluate(() => window.changes)
  const results = () => page.evaluate(() => window.restoreResults)
  const level = () => page.locator('.glimpse-editor').getAttribute('data-reading-level')
  const mixed = '🌿\r\nsecond\rthird\ne\u0301\r\n'

  await t.test('restore reveals folded outline source once, preserving prior selection and adjacent edits', async () => {
    await mount(sample, 'restore.ts', 901, false, 4)
    await page.evaluate(() => view.focus())
    await key('x')
    const edited = 'x' + sample
    assert.deepEqual(await changes(), [edited])
    await page.evaluate(() => select([[view.state.doc.length, 2]]))
    const before = await selection()
    await act('summary')
    await act('outline')
    assert.ok(await page.evaluate(() => foldCount()) > 0)
    await restore(edited, mixed)
    await restore(mixed, 'ignored', id)
    assert.deepEqual(await results(), [[id, null, 2]])
    assert.equal(await level(), '4')
    assert.deepEqual(await page.evaluate(() => [foldCount(), view.hasFocus, view.dom.isConnected]), [0, true, true])
    await key('z')
    await act('undo')
    await act('undo')
    assert.deepEqual(await selection(), before)
    await act('undo')
    await act('redo')
    await act('redo')
    assert.deepEqual(await changes(), [edited, mixed, 'z' + mixed, mixed, edited, sample, edited, mixed])
  })

  await t.test('restore rejects stale serialized text without revealing or mutating history', async () => {
    await mount(sample, 'stale.ts', 902, false, 2)
    await restore(sample.replaceAll('\r\n', '\n'), mixed)
    const [[request, error, count]] = await results()
    assert.equal(request, id)
    assert.match(error, /changed/)
    assert.equal(count, 0)
    assert.equal(await level(), '2')
    assert.ok(await page.evaluate(() => foldCount()) > 0)
    await restore(sample, mixed, id)
    assert.equal((await results()).length, 1)
    await restore(sample, mixed)
    await act('undo')
    await act('undo')
    assert.deepEqual(await changes(), [mixed, sample])
  })

  await t.test('restore switches the newline style for typing and undo recovers the prior style', async () => {
    const original = 'first\r\nsecond'
    const revision = 'first\nsecond'
    await mount(original, 'style.txt', 904)
    await restore(original, revision)
    await key('Enter')
    await restore(revision, 'stale')
    assert.match((await results()).at(-1)[1], /changed/)
    await act('undo')
    await act('undo')
    await key('Enter')
    assert.deepEqual(await changes(), [revision, '\n' + revision, revision, original, '\r\n' + original])
  })

  await t.test('checkpoint restores respect the lock and undo exactly across empty and Unicode mixed endings', async () => {
    const buffer = 'const label = "🍂"\r\n'
    await mount(buffer, 'checkpoint.ts', 905, false, 4)
    const state = () => page.evaluate(() => sourceState())
    const lock = value => page.evaluate(value => window.lock(value), value)
    for (const checkpoint of ['', mixed]) {
      await lock(true)
      const before = await state()
      await restore(buffer, checkpoint)
      assert.match((await results()).at(-1)[1], /read-only/)
      assert.deepEqual(await state(), before)
      await lock(false)
      await restore(buffer, checkpoint)
      assert.equal((await results()).at(-1)[1], null)
      assert.deepEqual(await state(), [checkpoint, 1, 0])
      await lock(true)
      await act('undo')
      assert.deepEqual(await state(), [checkpoint, 1, 0])
      await lock(false)
      await act('undo')
      assert.deepEqual(await state(), [buffer, 0, 1])
      await act('redo')
      assert.deepEqual(await state(), [checkpoint, 1, 0])
      await act('undo')
    }
    assert.deepEqual(await changes(), ['', buffer, '', buffer, mixed, buffer, mixed, buffer])
  })

  await t.test('restore round-trips empty, mixed and newline-only revisions through undo and redo', async () => {
    await mount('', 'restore.txt', 903)
    const lf = mixed.replace(/\r\n?/g, '\n')
    const crlf = lf.replaceAll('\n', '\r\n')
    const versions = ['', mixed, lf, crlf, 'single\rreturn\r', '']
    for (let i = 1; i < versions.length; i++) await restore(versions[i - 1], versions[i])
    await restore('', '')
    assert.equal((await results()).length, versions.length)
    assert.ok((await results()).every(([, error]) => error === null))
    for (let i = 1; i < versions.length; i++) await act('undo')
    for (let i = 1; i < versions.length; i++) await act('redo')
    assert.deepEqual(await changes(), [...versions.slice(1), ...versions.slice(0, -1).reverse(), ...versions.slice(1)])
  })
}
