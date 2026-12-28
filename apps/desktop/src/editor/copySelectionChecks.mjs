import assert from 'node:assert/strict'

export async function copySelectionChecks(t, page, { mount, selection }) {
  let id = 21600
  const visible = 'copyVisibleSelection'
  const exact = 'copyExactSelection'
  const status = page.locator('.glimpse-editor .glimpse-copy-status[role=status]')
  const run = (action, requestId = ++id) => page.evaluate(command => jump(undefined, false, command), { action, requestId })
  const writes = () => page.evaluate(() => copyWrites)
  const before = () => page.evaluate(() => [sourceState(), foldCount(), view.state.selection.toJSON(), changes])
  const open = async (text, path = 'main.ts', level = 4, locked = false) => {
    await mount(text, path, ++id, false, level, false, false, undefined, undefined, locked)
    await page.evaluate(() => { window.copyWrites = [] })
  }
  const ranges = (...pairs) => page.evaluate(pairs => select(pairs), pairs)
  const all = () => page.evaluate(() => select([[view.state.doc.length, 0]]))
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      async writeText(text) {
        copyWrites.push(text)
        if (window.rejectCopy) throw new DOMException('Denied', 'NotAllowedError')
        if (window.pauseCopy) await new Promise(resolve => { window.completeCopy = resolve })
      },
    } })
  })
  const source = 'function read() {\r\n  const x = "🌿"\r  return x\n}'
  const normalized = source.replace(/\r\n?/g, '\n')

  await t.test('Exact and visible copies preserve mixed endings, edits, reverse selection, history and folds', async () => {
    await open(source)
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.line(2).to, insert: ' + 1' } }))
    await run('summary')
    await all()
    const state = await before()
    await run(visible)
    await run(visible, id)
    assert.deepEqual(await writes(), ['function read() {\n}'])
    assert.equal(await status.innerText(), 'Copied visible selection · Lines 1–4 · 1 fold omitted')
    assert.equal(await page.locator('.glimpse-editor .cm-announced').textContent(), await status.innerText())
    await run(exact)
    assert.deepEqual(await writes(), ['function read() {\n}', source.replace('"🌿"', '"🌿" + 1')])
    assert.equal(await status.innerText(), 'Copied exact selection · Lines 1–4 · 0 folds omitted')
    assert.deepEqual(await before(), state)
    assert.equal(await page.evaluate(() => view.hasFocus), true)
  })

  await t.test('Partial intersections clip at both ends and wholly hidden selections never clear the clipboard', async () => {
    const first = normalized.indexOf('const')
    const last = normalized.indexOf('return')
    for (const [from, to, payload] of [
      [9, last, 'read() {'], [first, normalized.length, '}'], [first, last, null],
    ]) {
      await open(source)
      await ranges([from, to])
      await run('summary')
      const state = await before()
      assert.equal(state[1], 1)
      await run(visible)
      assert.deepEqual(await writes(), payload ? [payload] : [])
      if (!payload) assert.match(await status.innerText(), /Lines 2–3 .*entirely folded/)
      await run(exact)
      const raw = i => i + Number(i > normalized.indexOf('\n'))
      assert.equal((await writes()).at(-1), source.slice(raw(from), raw(to)))
      assert.deepEqual(await before(), state)
    }
  })

  await t.test('Nested folds count as one omission and inline documentation never supplies a generated label', async () => {
    const nested = 'function outer() {\n  function inner() {\n    return 1\n  }\n  return inner()\n}'
    await open(nested)
    const inner = nested.indexOf('function inner')
    await ranges([inner, inner])
    await run('toggleFold')
    await ranges([0, 0])
    await run('toggleFold')
    await all()
    assert.equal(await page.evaluate(() => foldCount()), 2)
    await run(visible)
    assert.deepEqual(await writes(), ['function outer() {\n}'])
    assert.match(await status.innerText(), /1 fold omitted/)
    await open('const x = 1; /** First. Second. */ function f() { return 2 }', 'inline.js', 2)
    await all()
    await run(visible)
    assert.deepEqual(await writes(), ['const x = 1; \n function f() {\n}'])
    assert.match(await status.innerText(), /Line 1 · 2 folds omitted/)
  })

  await t.test('Preview gaps retain source separators without duplicating newlines or including generated labels', async () => {
    const text = ['function run(x) {', '  const a = 1', '  if (!x) return 0', '  const b = 2',
      '  work(x)', '  const c = 3', '  return x', '}'].join('\r\n')
    await open(text, 'run.ts', 3, true)
    await all()
    await run(visible)
    assert.deepEqual(await writes(), [['function run(x) {', '  if (!x) return 0', '  work(x)', '  return x', '}'].join('\r\n')])
    assert.match(await status.innerText(), /Lines 1–8 · 3 folds omitted/)
    await run(exact)
    assert.equal((await writes()).at(-1), text)
    assert.equal(await page.evaluate(() => foldCount()), 3)
  })

  await t.test('Read-only plain text rejects empty and multiple selections and normal copy remains independent', async () => {
    await open('a\r\n🌿\rb\nc', 'file.txt', 4, true)
    await run(visible)
    assert.match(await status.innerText(), /Select text/)
    await ranges([0, 1], [2, 4])
    await run(exact)
    assert.match(await status.innerText(), /single range/)
    await ranges([7, 2])
    assert.equal(await status.count(), 0)
    const ordinary = await page.evaluate(() => {
      const clipboardData = new DataTransfer()
      view.contentDOM.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData }))
      return clipboardData.getData('text/plain')
    })
    assert.equal(ordinary, '🌿\nb\n')
    assert.deepEqual(await writes(), [])
    await run(exact)
    await run(visible)
    assert.deepEqual(await writes(), ['🌿\rb\n', '🌿\rb\n'])
    assert.match(await status.innerText(), /Lines 2–3/)
  })

  await t.test('Clipboard denial retains selection and delayed results cannot replace newer feedback', async () => {
    await open(source)
    await all()
    const selected = await selection()
    await page.evaluate(() => { window.rejectCopy = true })
    await run(exact)
    assert.match(await status.innerText(), /Clipboard write failed/)
    assert.deepEqual(await selection(), selected)
    await page.evaluate(() => { window.rejectCopy = false; window.pauseCopy = true })
    await run(visible)
    await page.evaluate(() => { window.pauseCopy = false })
    await run(exact)
    await page.evaluate(() => completeCopy())
    assert.match(await status.innerText(), /Copied exact selection/)
    assert.deepEqual(await writes(), [source, source, source])
  })
  await page.evaluate(() => { delete navigator.clipboard })
}
