import assert from 'node:assert/strict'

export async function browseBlockChecks(t, page, { mount, key, latest, sample }) {
  const enable = () => page.evaluate(() => {
    window.browseRequests = 0
    setBrowseShortcut(() => window.browseRequests++)
    view.focus()
  })
  const count = () => page.evaluate(() => window.browseRequests)
  const active = selector => page.evaluate(selector => document.activeElement.matches(selector), selector)

  await t.test('F6 then B requests Browse once and Escape restores ordinary typing', async () => {
    await mount(sample, 'browse.ts', 'browse', false, 4)
    await enable()
    await key('F6')
    assert.ok(await active('[data-level="4"]'))
    await page.keyboard.down('b')
    await page.keyboard.down('b')
    await page.keyboard.up('b')
    assert.equal(await count(), 1)
    assert.ok(await active('[data-level="4"]'))
    assert.equal(await latest(), undefined)
    await key('Escape')
    assert.ok(await active('.cm-content'))
    await key('b')
    assert.equal(await latest(), 'b' + sample)
    await key('F6')
    await key('F6')
    await key('b')
    assert.equal(await latest(), 'bb' + sample)
    assert.equal(await count(), 1)
  })

  await t.test('Browse ignores modifiers, composition, missing callback and other controls', async () => {
    await mount('fn work() {}', 'browse.rs', 'browse-rust')
    await enable()
    await key('F6')
    const ignored = () => page.evaluate(() => [
      { altKey: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true },
      { isComposing: true }, { keyCode: 229 }, { repeat: true },
    ].every(options => {
      const event = new KeyboardEvent('keydown', { key: 'b', bubbles: true, cancelable: true, ...options })
      document.activeElement.dispatchEvent(event)
      return !event.defaultPrevented || event.repeat
    }))
    assert.ok(await ignored())
    assert.equal(await count(), 0)
    await key('b')
    assert.equal(await count(), 1)
    await page.getByRole('button', { name: 'Find', exact: true }).focus()
    await key('b')
    await key('Enter')
    await key('b')
    assert.equal(await page.locator('.cm-search input[name=search]').inputValue(), 'b')
    await key('Escape')
    await page.evaluate(() => setBrowseShortcut(undefined))
    await page.locator('[data-level="3"]').focus()
    await key('b')
    assert.equal(await count(), 1)
  })

  await t.test('read-only distraction-free navigation supports Browse from controls and outline', async () => {
    await mount('def a():\n    return 1\n\ndef b():\n    return 2', 'browse.py', 'browse-python')
    await enable()
    await page.evaluate(() => { lock(true); setDistractionFree(true) })
    await key('F6')
    await key('b')
    assert.equal(await count(), 1)
    await key('1')
    await key('j')
    await page.waitForSelector('.glimpse-symbols button:focus')
    await key('b')
    assert.equal(await count(), 2)
    assert.ok(await active('.glimpse-symbols button'))
    await key('Escape')
    assert.ok(await active('.cm-content'))
    assert.ok(await page.locator('.glimpse-tools').isHidden())
    assert.equal(await latest(), undefined)
  })

  await t.test('Browse stays outside references and unsupported source', async () => {
    await mount(sample, 'primary.js', 'browse-reference')
    await enable()
    await page.evaluate(() => jump(undefined, false, undefined, undefined, undefined,
      { path: 'ref.ts', text: 'function ref() {}' }))
    await page.locator('.glimpse-reference .cm-content').focus()
    await key('b')
    assert.equal(await count(), 0)
    await mount('', 'plain.txt', 'browse-plain')
    await enable()
    await key('b')
    assert.equal(await latest(), 'b')
    assert.equal(await page.locator('.glimpse-levels').count(), 0)
    assert.equal(await count(), 0)
  })
}
