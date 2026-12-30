import assert from 'node:assert/strict'

export async function searchPresentationChecks(t, page, { mount, key, click }) {
  const search = page.locator('.cm-search')
  const find = search.locator('[name=search]')
  const close = search.locator('[name=close]')
  const text = 'const row = 0\r\n'.repeat(90) + 'const result = needle'

  await t.test('Find icon buttons navigate matches, select all and close without editing', async () => {
    await mount('one two one', 'icons.ts', 'find-icons', false, 4)
    await click('Find')
    await find.pressSequentially('one')
    for (const [name, offset] of [['Next match', 0], ['Next match', 8], ['Previous match', 0]]) {
      const button = search.getByRole('button', { name, exact: true })
      assert.ok((await button.getAttribute('title')).includes('Enter'))
      await button.click()
      assert.ok(await button.evaluate(el => document.activeElement === el))
      assert.equal(await page.evaluate(() => view.state.selection.main.from), offset)
    }
    await search.getByRole('button', { name: 'Select all matches' }).click()
    assert.deepEqual(await page.evaluate(() => view.state.selection.ranges.map(r => [r.from, r.to])), [[0, 3], [8, 11]])
    await search.getByRole('button', { name: 'Close search' }).click()
    assert.ok(await page.evaluate(() => view.hasFocus))
    assert.deepEqual(await page.evaluate(() => sourceState()), ['one two one', 0, 0])
  })

  for (const locked of [false, true]) {
    await t.test('Narrow Find keeps matches and enlarged keyboard targets visible, locked=' + locked, async () => {
      await mount(text, 'find.ts', 'find-' + locked, false, 4, false, false, undefined, undefined, locked)
      await page.locator('.glimpse-editor').evaluate(el => {
        el.style.width = '320px'
        el.style.height = '320px'
      })
      await click('Find')
      await find.pressSequentially('needle')
      await key('Enter')
      await page.waitForFunction(() => {
        const match = view.dom.querySelector('.cm-searchMatch-selected')?.getBoundingClientRect()
        const frame = view.scrollDOM.getBoundingClientRect()
        return match && match.top >= frame.top && match.bottom <= frame.bottom
      })
      assert.equal(await search.locator('[name=replaceAll]').count(), locked ? 0 : 1)
      if (!locked) {
        await search.getByRole('button', { name: 'Replace', exact: true }).click()
        await find.focus()
      }
      assert.ok(await search.evaluate(el => {
        const top = field => Math.round(el.querySelector(field).getBoundingClientRect().top)
        const controls = [...el.querySelectorAll('label, button')]
        return controls.every(node => node.offsetHeight >= 24 && node.offsetWidth >= 24) &&
          top('[name=search]') === top('[name=select]') &&
          (!el.querySelector('[name=replaceAll]') || top('input[name=replace]') === top('[name=replaceAll]'))
      }))
      await search.locator('input, button, label').evaluateAll(nodes => {
        for (const node of nodes) node.style.fontSize = '24px'
      })
      const controls = search.locator('input, button')
      for (let index = 1; index < await controls.count(); index++) {
        await key(page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab')
        assert.ok(await controls.nth(index).evaluate(node => {
          const group = node.closest('.cm-panels')
          const bounds = group.getBoundingClientRect()
          const box = node.getBoundingClientRect()
          return node.matches(':focus-visible') && group.scrollWidth <= group.clientWidth &&
            box.left >= bounds.left + 3 && box.right <= bounds.right - 3 &&
            box.top >= bounds.top + 3 && box.bottom <= bounds.bottom - 3
        }), await controls.nth(index).getAttribute('name'))
      }
      assert.ok(await close.evaluate(node => node === document.activeElement))
      await key('Escape')
      assert.ok(await page.evaluate(() => view.hasFocus))
      assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 0])
    })
  }
}
