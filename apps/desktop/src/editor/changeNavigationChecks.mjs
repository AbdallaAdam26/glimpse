import assert from 'node:assert/strict'

export async function changeNavigationChecks(t, page, compare) {
  const previous = page.getByRole('button', { name: 'Previous change' })
  const next = page.getByRole('button', { name: 'Next change' })
  const status = page.locator('.disk-navigation [role=status]')
  const collapsed = page.locator('.cm-collapsedLines')
  const shared = Array.from({ length: 120 }, (_, i) => 'same ' + i + '\n').join('')
  const second = shared.replaceAll('same', 'other')
  const deleted = 'removed 🌿\n'.repeat(30)
  const disk = 'old\n' + shared + deleted + second + 'end\n'
  const buffer = 'new\n' + shared + second + 'inserted\nend\n'

  async function check(index, offset, label, button) {
    assert.equal(await status.innerText(), 'Change ' + index + ' of 3')
    assert.equal(await previous.isDisabled(), index === 1)
    assert.equal(await next.isDisabled(), index === 3)
    if (button) assert.ok(await button.evaluate(el => el === document.activeElement))
    assert.deepEqual(await page.evaluate(() => [
      diff.state.selection.main.head, diff.state.doc.toString(), diff.state.readOnly,
    ]), [offset, buffer, true])
    await page.waitForFunction(label => {
      const target = diff.dom.querySelector('.cm-change-target')
      const line = target?.matches('.cm-changedLine') ? target :
        target?.previousElementSibling?.querySelector('.cm-deletedLine')
      if (!line?.textContent.includes(label)) return false
      const bounds = diff.scrollDOM.getBoundingClientRect()
      const rect = line.getBoundingClientRect()
      return rect.top >= bounds.top - 1 && rect.bottom <= bounds.bottom + 1
    }, label)
    assert.equal(await page.evaluate(() => diff.state.selection.main.head), offset)
  }

  await t.test('keyboard jumps release only the comparison’s previous native selection', async () => {
    await compare(disk, buffer)
    await next.focus()
    const selectText = selector => page.evaluate(selector => {
      const selection = getSelection()
      selection.selectAllChildren(document.querySelector(selector))
      return selection.toString()
    }, selector)
    assert.equal(await selectText('.disk-diff .cm-changedLine'), 'new')
    await page.keyboard.press('Enter')
    await check(2, 4 + shared.length, 'removed 🌿', next)
    assert.equal(await page.evaluate(() => getSelection().rangeCount), 0)
    const outside = await selectText('.disk-old')
    assert.match(outside, /On disk/)
    await page.keyboard.press('Space')
    await check(3, buffer.indexOf('inserted'), 'inserted', next)
    assert.equal(await page.evaluate(() => getSelection().toString()), outside)
    await page.evaluate(() => compare(null))
  })

  await t.test('local revision navigation distinguishes line-ending-only changes across collapsed lines', async () => {
    await compare('first\r\n' + shared + 'last\r', 'first\n' + shared + 'last', 'revision')
    const target = page.locator('.disk-diff .cm-change-target')
    assert.equal(await status.innerText(), 'Change 1 of 2')
    assert.equal(await target.innerText(), 'first⟨LF⟩')
    assert.equal(await collapsed.count(), 1)
    await next.press('Enter')
    assert.equal(await status.innerText(), 'Change 2 of 2')
    assert.equal(await target.innerText(), 'last')
    assert.equal(await page.locator('.cm-deletedLine').filter({ hasText: 'last' }).innerText(), 'last⟨CR⟩')
    await previous.press('Space')
    assert.equal(await target.innerText(), 'first⟨LF⟩')
    assert.equal(await page.locator('.cm-deletedLine').first().innerText(), 'first⟨CRLF⟩')
  })

  for (const baseline of ['disk', 'checkpoint', 'recovery', 'revision']) {
    await t.test(baseline + ' navigation reaches deletion-only and inserted lines without wrapping or stealing focus', async () => {
      const style = await page.addStyleTag({ content: '.disk-comparison { height: 210px; width: 254px }' })
      try {
        await compare(disk, buffer, baseline)
        await check(1, 0, 'new')
        assert.ok(await page.locator('.disk-comparison').evaluate(el => el.scrollWidth <= el.clientWidth))
        assert.equal(await collapsed.count(), 2)
        await next.press('Enter')
        await check(2, 4 + shared.length, 'removed 🌿', next)
        await page.keyboard.press('Space')
        await check(3, buffer.indexOf('inserted'), 'inserted', next)
        await page.keyboard.press('Enter')
        await check(3, buffer.indexOf('inserted'), 'inserted', next)
        assert.equal(await collapsed.count(), 2)
        await collapsed.first().press('Enter')
        await page.locator('.cm-line').filter({ hasText: /^same 5$/ }).waitFor({ state: 'attached' })
        await previous.press('Space')
        await check(2, 4 + shared.length, 'removed 🌿', previous)
        await page.keyboard.press('Enter')
        await check(1, 0, 'new', previous)
        await page.locator('.cm-line').filter({ hasText: /^same 5$/ }).waitFor({ state: 'attached' })
        await page.keyboard.press('Space')
        await check(1, 0, 'new', previous)
        await next.press('Enter')
        await page.keyboard.press('Enter')
        await check(3, buffer.indexOf('inserted'), 'inserted', next)
        await collapsed.first().waitFor({ state: 'attached' })
        await compare('before', 'after', baseline)
        assert.equal(await status.innerText(), 'Change 1 of 1')
        assert.ok(await next.evaluate(el => el === document.activeElement))
        assert.ok(await previous.isDisabled() && await next.isDisabled())
        assert.equal(await page.evaluate(() => diff.state.selection.main.head), 0)
        await compare('after', 'after', baseline)
        assert.equal(await status.count(), 0)
      } finally {
        await style.evaluate(el => el.remove())
      }
    })
  }
}
