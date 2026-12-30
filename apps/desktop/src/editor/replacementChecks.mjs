import assert from 'node:assert/strict'
import { searchPresentationChecks } from './searchPresentationChecks.mjs'

export async function replacementChecks(t, page, { mount, sample, selection, key, click }) {
  await searchPresentationChecks(t, page, { mount, key, click })
  const tab = page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab'
  const panel = page.getByRole('region', { name: 'Review replacements' })
  const find = page.locator('.cm-search [name=search]')
  const replace = page.locator('.cm-search input[name=replace]')
  const trigger = page.locator('.cm-search [name=replaceAll]')
  const cancel = panel.getByRole('button', { name: 'Cancel' })
  const apply = panel.getByRole('button', { name: 'Apply all' })
  const state = () => page.evaluate(() => sourceState())
  const focused = locator => locator.evaluate(node => document.activeElement === node)
  let id = 3200

  async function start(text, query, replacement, { regexp = false, level = 4 } = {}) {
    await mount(text, 'replace.ts', ++id, false, level)
    await click('Find')
    await find.fill(query)
    if (regexp) await page.locator('.cm-search [name=re]').check()
    const toggle = page.getByRole('button', { name: 'Replace', exact: true })
    if (await toggle.isVisible()) await toggle.click()
    await replace.fill(replacement)
    await replace.press(tab)
  }

  await t.test('short editors keep source, replacement samples and focused controls visible', async () => {
    const original = page.viewportSize()
    const text = 'const red = "red"\r\nconst next = red + red'
    const inPanel = locator => locator.evaluate(node => {
      const bounds = node.closest('.cm-panels-top').getBoundingClientRect()
      const rect = node.getBoundingClientRect()
      return document.activeElement === node && rect.top >= bounds.top && rect.bottom <= bounds.bottom
    })
    try {
      for (const [width, height, available] of [[320, 420, 245], [360, 360, 213]]) {
        await page.setViewportSize({ width, height })
        await start(text, 'red', 'blue')
        await page.locator('.glimpse-buffer').evaluate((el, size) => { el.style.height = size + 'px' }, available)
        await key(tab)
        assert.ok(await inPanel(trigger))
        await key('Enter')
        assert.ok(await inPanel(cancel))
        assert.ok(await panel.evaluate(node => {
          const group = node.closest('.cm-panels-top')
          const scroller = view.scrollDOM
          const first = node.querySelector('li').getBoundingClientRect()
          return group.scrollHeight > group.clientHeight && group.scrollWidth <= group.clientWidth &&
            first.bottom <= group.getBoundingClientRect().bottom &&
            scroller.clientHeight >= 2 * parseFloat(getComputedStyle(scroller).lineHeight) + 28
        }))
        await key(tab)
        assert.ok(await inPanel(apply))
        const expanded = await page.locator('.glimpse-buffer').evaluate(el => new Promise(resolve => {
          const group = el.querySelector('.cm-panels-top')
          const observer = new ResizeObserver(() => {
            observer.disconnect()
            resolve(group.scrollHeight <= group.clientHeight)
          })
          observer.observe(group)
          el.style.height = '600px'
        }))
        assert.ok(expanded)
        await page.locator('.glimpse-buffer').evaluate((el, size) => { el.style.height = size + 'px' }, available)
        await page.waitForFunction(() => {
          const group = view.dom.querySelector('.cm-panels-top')
          return group.querySelector('li').getBoundingClientRect().bottom <= group.getBoundingClientRect().bottom
        })
        assert.ok(await inPanel(apply))
        await key(tab)
        assert.ok(await focused(panel.getByRole('list')))
        await key('Escape')
        assert.ok(await inPanel(trigger))
        assert.deepEqual(await state(), [text, 0, 0])
      }
    } finally {
      await page.setViewportSize(original)
    }
  })

  await t.test('Replace All previews regex captures and applies one isolated undoable CRLF edit', async () => {
    const text = 'item1\r\nitem22\r\nitem3 item4'
    await start(text, 'item([0-9]+)', '$1:$&', { regexp: true })
    await trigger.press('Enter')
    assert.equal(await focused(cancel), true)
    assert.deepEqual(await state(), [text, 0, 0])
    assert.match(await panel.innerText(), /4 replacements/)
    assert.deepEqual(await panel.locator('li b').allTextContents(), ['L1', 'L2', 'L3'])
    assert.deepEqual(await panel.locator('code').allTextContents(), ['item1', '1:item1', 'item22', '22:item22', 'item3', '3:item3'])
    await key('Escape')
    assert.equal(await panel.count(), 0)
    assert.equal(await focused(trigger), true)
    assert.deepEqual(await state(), [text, 0, 0])
    await trigger.press('Space')
    await key(tab)
    assert.equal(await focused(apply), true)
    await key('Enter')
    assert.equal(await focused(trigger), true)
    const after = '1:item1\r\n22:item22\r\n3:item3 4:item4'
    assert.deepEqual(await state(), [after, 1, 0])
    assert.deepEqual(await page.evaluate(() => changes), [after])
    await click('Undo')
    assert.deepEqual(await state(), [text, 0, 1])
    await click('Redo')
    assert.deepEqual(await state(), [after, 1, 0])
  })

  await t.test('Replace All reveals a single folded target, preserves selection and leaves unrelated folds intact', async () => {
    const text = sample + sample.replace('read', 'other').replace('🌿', 'other')
    await start(text, '🌿', 'leaf', { level: 2 })
    assert.equal(await page.evaluate(() => foldCount()), 2)
    const before = await selection()
    await trigger.click()
    assert.match(await panel.innerText(), /1 replacement · Hidden code revealed/)
    await trigger.click()
    assert.equal(await focused(cancel), true)
    assert.equal(await page.evaluate(() => foldCount()), 1)
    assert.deepEqual(await selection(), before)
    assert.deepEqual(await state(), [text, 0, 0])
    await apply.click()
    assert.equal(await page.evaluate(() => foldCount()), 1)
    assert.deepEqual(await state(), [text.replace('🌿', 'leaf'), 1, 0])
    await click('Undo')
    assert.deepEqual(await state(), [text, 0, 1])
  })

  await t.test('Replace All invalidates pending changes on input, edits, lock and search close', async () => {
    const text = 'red red'
    await start(text, 'red', 'blue')
    await trigger.click()
    const stale = await apply.elementHandle()
    await replace.fill('green')
    assert.equal(await panel.count(), 0)
    await stale.evaluate(button => button.click())
    await trigger.click()
    assert.deepEqual(await panel.locator('code').allTextContents(), ['red', 'green', 'red', 'green'])
    await find.fill('re')
    assert.equal(await panel.count(), 0)
    await trigger.click()
    await page.locator('.cm-search [name=case]').check()
    assert.equal(await panel.count(), 0)
    await trigger.click()
    await page.evaluate(() => lock(true))
    assert.equal(await panel.count(), 0)
    assert.equal(await trigger.count(), 0)
    await page.evaluate(() => lock(false))
    await page.locator('.replace-toggle').click()
    await trigger.click()
    await page.locator('.cm-search [name=close]').click()
    assert.equal(await panel.count(), 0)
    assert.deepEqual(await state(), [text, 0, 0])
    await click('Find')
    await page.locator('.replace-toggle').click()
    await trigger.click()
    const old = await apply.elementHandle()
    await page.evaluate(() => view.dispatch({ changes: { from: 0, insert: 'x' } }))
    assert.equal(await panel.count(), 0)
    await old.evaluate(button => button.click())
    assert.deepEqual(await state(), ['x' + text, 1, 0])
  })

  await t.test('Replace All handles adjacent deletions, cancel and a single visible replacement', async () => {
    await start('aaa', 'a', '')
    await trigger.click()
    assert.match(await panel.innerText(), /3 replacements/)
    assert.deepEqual(await panel.locator('code').allTextContents(), ['a', 'a', 'a'])
    assert.deepEqual(await panel.locator('em').allTextContents(), ['Empty', 'Empty', 'Empty'])
    await cancel.click()
    assert.deepEqual(await state(), ['aaa', 0, 0])
    await trigger.click()
    await apply.click()
    assert.deepEqual(await state(), ['', 1, 0])
    await click('Undo')
    assert.deepEqual(await state(), ['aaa', 0, 1])
    await start('one two', 'one', 'first')
    await trigger.click()
    assert.equal(await panel.count(), 0)
    assert.deepEqual(await state(), ['first two', 1, 0])
  })

  await t.test('Replace All bounds literal samples without markup or broken emoji and isolates adjacent edits', async () => {
    const replacement = '<b>' + 'x'.repeat(116) + '🌿</b>'
    const text = 'hi\r\nhi\rhi\nhi'
    await start(text, 'hi', replacement)
    await page.evaluate(() => view.dispatch({ changes: { from: 0, insert: '!' }, userEvent: 'input.type' }))
    await page.locator('.glimpse-editor').evaluate(node => { node.style.width = '320px' })
    await trigger.click()
    assert.ok(await panel.evaluate(node => [node, node.querySelector('ol')].every(el => el.scrollWidth <= el.clientWidth)))
    assert.equal(await panel.locator('code b').count(), 0)
    assert.equal(await panel.locator('code').nth(1).textContent(), replacement.slice(0, 119))
    assert.equal(await panel.getByText(/truncated/).count(), 3)
    await apply.click()
    assert.deepEqual(await state(), ['!' + text.replaceAll('hi', replacement), 2, 0])
    await click('Undo')
    assert.deepEqual(await state(), ['!' + text, 1, 1])
  })

  await t.test('Replace All reveals every affected fold and uses the original line numbers for multiline replacements', async () => {
    const text = 'function a(){\r\n  call()\r\n}\r\nfunction b(){\r\n  call()\r\n}'
    await start(text, 'call()', 'a()\\n  b()', { level: 2 })
    assert.equal(await page.evaluate(() => foldCount()), 2)
    await trigger.click()
    assert.equal(await page.evaluate(() => foldCount()), 0)
    assert.deepEqual(await panel.locator('li b').allTextContents(), ['L2', 'L5'])
    assert.deepEqual(await panel.locator('code').allTextContents(), ['call()', 'a()\n  b()', 'call()', 'a()\n  b()'])
    assert.deepEqual(await state(), [text, 0, 0])
    await apply.click()
    assert.deepEqual(await state(), [text.replaceAll('call()', 'a()\r\n  b()'), 1, 0])
    await click('Undo')
    assert.deepEqual(await state(), [text, 0, 1])
  })
}
