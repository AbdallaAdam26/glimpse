import assert from 'node:assert/strict'

export async function jumpHistoryChecks(t, page, { mount, click, selection }) {
  let id = 0
  const go = line => page.evaluate(request => jump(request), { line, requestId: ++id })
  const list = () => page.evaluate(() => listJumps())
  const rows = () => page.evaluate(() => historyLists.at(-1).map(({ direction, distance, line }) => [direction, distance, line]))
  const restore = (direction, distance) => page.evaluate(([direction, distance]) => {
    const item = historyLists.at(-1).find(i => i.direction === direction && i.distance === distance)
    return [item.restore(), view.hasFocus, view.state.doc.lineAt(view.state.selection.main.head).number, item.restore()]
  }, [direction, distance])

  await t.test('Jump picker travels both ways synchronously and retains intermediate stops and reversed selections', async () => {
    const text = '🌱first\r\nsecond\rthird\nfourth'
    await mount(text, 'jump.txt', 'jump-list')
    await page.evaluate(() => select([[7, 2], [9, 10]]))
    const origin = await selection()
    for (const n of [2, 3, 4]) await go(n)
    assert.equal(await page.evaluate(() => historyLists.length), 0)
    await list()
    assert.deepEqual(await rows(), [['back', 1, 3], ['back', 2, 2], ['back', 3, 1]])
    assert.deepEqual(await page.evaluate(() => historyLists[0].map(i => [i.column, i.excerpt])),
      [[1, 'third'], [1, 'second'], [3, '🌱first']])
    await page.locator('.glimpse-tools button').first().focus()
    assert.deepEqual(await restore('back', 2), [true, true, 2, false])
    assert.deepEqual(await rows(), [['back', 1, 1], ['forward', 1, 3], ['forward', 2, 4]])
    assert.deepEqual(await restore('forward', 2), [true, true, 4, false])
    assert.deepEqual(await restore('back', 3), [true, true, 1, false])
    assert.deepEqual(await selection(), origin)
    assert.deepEqual(await rows(), [['forward', 1, 2], ['forward', 2, 3], ['forward', 3, 4]])
    await go(3)
    assert.deepEqual(await rows(), [['back', 1, 1]])
    assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 0])
  })

  await t.test('Jump picker rejects obsolete subscriptions, changed history, edits, undo and replaced views', async () => {
    await mount('one\ntwo\nthree', 'changes.ts', 'jump-stale')
    await list()
    assert.deepEqual(await rows(), [])
    await go(2)
    await page.evaluate(() => { window.savedJump = historyLists.at(-1)[0]; listJumps() })
    assert.equal(await page.evaluate(() => savedJump.restore()), false)
    await page.evaluate(() => { window.savedJump = historyLists.at(-1)[0]; listJumps(false) })
    assert.equal(await page.evaluate(() => savedJump.restore()), false)
    await list()
    await go(3)
    assert.equal(await page.evaluate(() => historyLists.at(-2)[0].restore()), false)
    await page.evaluate(() => {
      window.savedJump = historyLists.at(-1)[0]
      view.dispatch({ changes: { from: 0, to: 3, insert: 'ONE' } })
    })
    assert.deepEqual(await rows(), [])
    assert.equal(await page.evaluate(() => savedJump.restore()), false)
    await click('Undo')
    assert.equal(await page.evaluate(() => savedJump.restore()), false)
    await go(1)
    await page.evaluate(() => { window.savedJump = historyLists.at(-1)[0] })
    await mount('one\ntwo\nthree', 'other.ts', 'jump-stale')
    assert.equal(await page.evaluate(() => savedJump.restore()), false)
    await list()
    assert.deepEqual(await rows(), [])
  })

  await t.test('Read-only jump picker resumes from outline and reveals only destination folds', async () => {
    await mount('function a() {\n  return 1\n}\nfunction b() {\n  return 2\n}\nfunction c() {}', 'folds.ts', 'jump-folds', false, 4)
    await go(2)
    await go(5)
    await go(7)
    await click('Summary')
    await click('Symbol outline')
    await page.evaluate(() => lock(true))
    await list()
    assert.equal(await page.evaluate(() => foldCount()), 2)
    assert.deepEqual(await restore('back', 2), [true, true, 2, false])
    assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '2')
    assert.equal(await page.evaluate(() => foldCount()), 1)
    assert.deepEqual(await restore('forward', 1), [true, true, 5, false])
    assert.equal(await page.evaluate(() => foldCount()), 0)
    assert.deepEqual(await page.evaluate(() => changes), [])
  })

  await t.test('Multi-step restores preserve skipped viewport snapshots and existing undo history', async () => {
    const text = ('line ' + 'x'.repeat(240) + '\n').repeat(200)
    await mount(text, 'viewport.txt', 'jump-viewport')
    const viewport = () => page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      return [view.scrollDOM.scrollTop, view.scrollDOM.scrollLeft]
    })
    await page.evaluate(() => {
      const root = view.dom.closest('.glimpse-editor')
      root.style.width = '480px'
      root.style.height = '240px'
      view.dispatch({ changes: { from: 0, insert: 'edit' } })
    })
    const stops = []
    for (const line of [30, 80, 140]) {
      await go(line)
      await viewport()
      await page.evaluate(left => { view.scrollDOM.scrollLeft = left; view.scrollDOM.scrollTop += 12 }, line * 2)
      const position = await viewport()
      assert.ok(position[0] > 0 && position[1] === line * 2)
      stops.push(position)
    }
    await list()
    assert.deepEqual(await restore('back', 2), [true, true, 30, false])
    assert.deepEqual(await viewport(), stops[0])
    assert.deepEqual(await restore('forward', 1), [true, true, 80, false])
    assert.deepEqual(await viewport(), stops[1])
    assert.deepEqual(await restore('forward', 1), [true, true, 140, false])
    assert.deepEqual(await viewport(), stops[2])
    assert.deepEqual(await page.evaluate(() => sourceState()), ['edit' + text, 1, 0])
    await click('Undo')
    assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 1])
    assert.deepEqual(await rows(), [])
  })

  await t.test('Jump picker caps history and uses short inert Unicode-safe excerpts around the head', async () => {
    const first = '🌿'.repeat(125) + '\tHERE\u202e' + '🌱'.repeat(125)
    await mount(first + '\nline'.repeat(70), 'long.txt', 'jump-bounds')
    await page.evaluate(() => select([[251, 251]]))
    await go(2)
    await list()
    const excerpt = await page.evaluate(() => historyLists[0][0].excerpt)
    assert.ok(excerpt.length <= 160)
    assert.match(excerpt, /HERE/)
    assert.doesNotMatch(excerpt, /[\p{Cc}\p{Cs}\p{Cf}]/u)
    await page.evaluate(() => {
      for (let line = 3; line <= 71; line++) jump({ line, requestId: 1000 + line })
    })
    assert.equal((await rows()).length, 64)
    assert.deepEqual(await restore('back', 64), [true, true, 7, false])
    assert.deepEqual(await restore('forward', 64), [true, true, 71, false])
  })
}
