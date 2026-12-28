import assert from 'node:assert/strict'

export async function diskChecks(t, page) {
  const compare = (disk, buffer) => page.evaluate(props => compare(props), { path: 'session.ts', disk, buffer })
  const old = page.locator('.disk-diff .cm-deletedLine')
  const current = page.locator('.disk-diff .cm-changedLine')
  await t.test('disk comparison is read-only, labeled, wrapped and keyboard expandable', async () => {
    await page.setViewportSize({ width: 320, height: 640 })
    const prefix = Array.from({ length: 40 }, (_, i) => 'line ' + i + '\r\n').join('')
    const disk = prefix + 'const a = "<script>🌿' + 'w'.repeat(90) + '"'
    const buffer = prefix + 'const a = "🍂' + 'w'.repeat(90) + '"'
    await compare(disk, buffer)
    assert.match(await old.innerText(), /<script>🌿/)
    assert.match(await current.innerText(), /🍂/)
    assert.equal(await page.locator('.cm-chunkButtons').count(), 0)
    assert.match(await old.evaluate(el => getComputedStyle(el, '::before').content), /−/)
    assert.match(await current.evaluate(el => getComputedStyle(el, '::before').content), /\+/)
    assert.equal(await page.evaluate(() => diff.scrollDOM.scrollWidth <= diff.scrollDOM.clientWidth + 1), true)
    const content = page.getByLabel(/Read-only comparison/)
    await content.focus()
    await page.keyboard.type('x')
    await page.keyboard.press('Backspace')
    assert.deepEqual(await page.evaluate(() => {
      diff.dispatch({ changes: { from: 0, insert: 'x' } })
      return [diff.state.readOnly, diff.contentDOM.isContentEditable, diff.state.doc.toString()]
    }), [true, false, buffer.replaceAll('\r\n', '\n')])
    const collapsed = page.getByRole('button', { name: /unchanged lines/ })
    await collapsed.focus()
    await page.keyboard.press('Enter')
    assert.equal(await collapsed.count(), 0)
    assert.equal(await page.evaluate(() => document.activeElement === diff.contentDOM), true)
    const color = await current.evaluate(el => getComputedStyle(el).backgroundColor)
    await page.evaluate(() => document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light')
    assert.notEqual(await current.evaluate(el => getComputedStyle(el).backgroundColor), color)
  })
  await t.test('disk comparison refreshes, distinguishes line endings and cleans up', async () => {
    await page.evaluate(() => window.previous = diff)
    await compare('a\rb\r\n', 'a\nb\n')
    assert.equal(await page.evaluate(() => previous.destroyed && !previous.dom.isConnected), true)
    assert.match(await old.allTextContents().then(lines => lines.join('')), /⟨CR⟩b⟨CRLF⟩/)
    assert.match(await current.first().innerText(), /⟨LF⟩/)
    await compare('a\n', 'a')
    assert.match(await old.first().innerText(), /⟨LF⟩/)
    await compare('', 'inserted')
    assert.equal(await current.innerText(), 'inserted')
    await compare('deleted', '')
    assert.equal(await old.innerText(), 'deleted')
    await page.evaluate(() => { window.previous = diff; compare(null) })
    assert.equal(await page.evaluate(() => previous.destroyed && !previous.dom.isConnected), true)
  })
  await t.test('disk comparison limits pathological inputs before mounting', async () => {
    await compare('header\n' + 'old\n'.repeat(2100), 'header\n')
    assert.equal(await page.getByText(/single change spans/).count(), 1)
    await compare('header\n' + 'same\n'.repeat(2100), 'new\n' + 'same\n'.repeat(2100))
    assert.equal(await current.first().innerText(), 'new')
    for (const text of ['a'.repeat(10001), '\n'.repeat(10000), ('a'.repeat(100) + '\n').repeat(3000)]) {
      await compare('', text)
      assert.equal(await page.locator('.disk-diff').count(), 0)
      assert.equal(await page.getByText(/Too large for inline comparison/).count(), 1)
    }
  })
}
