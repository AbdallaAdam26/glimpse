import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad, start } from './fixture.mjs'

const focused = locator => locator.evaluate(node => document.activeElement === node)

for (const [width, mode] of [[320, 'dark'], [1120, 'light']]) {
  test('Reading returns pointer and keyboard focus without stale file hints at ' + width, async t => {
    const { page, editor, key, errors } = await start(t, 'const count = 1', width,
      { defaultLevel: 4, fontSize: 14 }, { mode, dark: {}, light: {} })
    const button = name => page.getByRole('button', { name, exact: true })
    const reading = button('Reading')
    const dialog = page.getByRole('dialog', { name: 'Reading settings' })
    const commands = button('Commands')
    const hint = page.locator('.file-hint')
    const tab = page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab'

    await reading.click()
    await dialog.waitFor()
    await key('Escape')
    await dialog.waitFor({ state: 'hidden' })
    assert.ok(await focused(reading), 'startup')

    await page.getByRole('button', { name: /Open file/ }).click()
    await editor.waitFor(initialLoad)
    for (const exit of ['Escape', 'Done', 'keyboard']) {
      if (exit === 'keyboard') await reading.press('Enter')
      else await reading.click()
      await dialog.waitFor()
      if (exit === 'Done') await button('Done').click()
      else await key('Escape')
      await dialog.waitFor({ state: 'hidden' })
      assert.ok(await focused(reading), exit)
      assert.equal(await hint.count(), 0)
      await key(tab)
      assert.ok(await focused(commands))
      assert.match(await hint.innerText(), /Commands/)
      await key('Shift+' + tab)
      assert.ok(await focused(reading))
      assert.equal(await hint.innerText(), 'Reading settings')
    }

    if (tab === 'Alt+Tab') {
      await reading.click()
      await dialog.waitFor()
      await key('Escape')
      await dialog.waitFor({ state: 'hidden' })
      await key('Tab')
      assert.ok(await focused(editor) || await focused(commands))
    }

    await commands.press('Enter')
    await page.getByRole('dialog', { name: 'Command palette' }).waitFor()
    await key('Escape')
    await page.locator('.picker').waitFor({ state: 'hidden' })
    assert.ok(await focused(commands))
    assert.equal(await hint.count(), 0)

    await editor.focus()
    await page.mouse.move(0, 200)
    await reading.hover()
    assert.equal(await hint.innerText(), 'Reading settings')
    await key(await page.evaluate(() => navigator.platform.includes('Mac')) ? 'Meta+f' : 'Control+f')
    await page.locator('.cm-search input:focus').waitFor()
    assert.equal(await hint.count(), 0)
    await key('Escape')
    assert.ok(await focused(editor))
    assert.deepEqual(errors, [])
  })
}
