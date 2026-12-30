import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'
import { folders } from './folderFixture.mjs'

const focused = element => element.evaluate(node => node === document.activeElement)

test('empty listings suggest available actions and keep parent navigation local', async t => {
  const { page, key, click, errors } = await start(t, '', 320)
  const browser = await folders(page)
  const filter = browser.getByRole('searchbox')
  await page.evaluate(() => {
    window.original = window.listings['']
    window.listings[''] = { entries: [], truncated: false }
  })
  await key('Control+Shift+o')
  await browser.getByText('No visible entries. Refresh or choose another folder.').waitFor()
  assert.ok(await focused(filter))
  assert.ok(await browser.getByRole('button', { name: 'Back' }).isDisabled())
  assert.equal(await browser.getByText('Enter Open').isVisible(), false)
  await filter.fill('missing')
  assert.equal(await browser.getByRole('button', { name: 'Clear filter' }).count(), 0)
  await page.evaluate(() => { window.listings[''] = window.original })
  await click('Refresh')
  await browser.getByText('README.md').waitFor()
  await key('Enter')
  await browser.getByText('index.ts').waitFor()
  await key('Enter')
  await browser.getByText(/No visible entries.*parent folder/).waitFor()
  assert.ok(await focused(filter))
  await key('Alt+ArrowUp')
  await browser.getByText('index.ts').waitFor()
  assert.ok(await focused(filter))
  await key('Escape')
  await browser.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})

test('zero matches can be cleared locally by keyboard and pointer without losing filter focus', async t => {
  const { page, key, calls, errors } = await start(t, '', 1160)
  const browser = await folders(page)
  const filter = browser.getByRole('searchbox')
  const clear = browser.getByRole('button', { name: 'Clear filter' })
  await key('Control+Shift+o')
  await browser.getByText('README.md').waitFor()
  await page.waitForFunction(() => !document.querySelector('.reading-guide'))
  const initial = await calls()
  for (const width of [1160, 768, 320]) {
    await page.setViewportSize({ width, height: 400 })
    const before = await filter.boundingBox()
    await filter.fill('absent')
    await clear.waitFor()
    assert.deepEqual(await filter.boundingBox(), before)
    assert.ok(await browser.getByText(/Partial listing/).isVisible())
    assert.equal(await browser.getByText('Enter Open').isVisible(), false)
    assert.ok(await browser.evaluate(node => node.scrollWidth <= node.clientWidth))
    await key('Enter')
    assert.ok(await focused(filter))
    if (width === 768) await clear.click()
    else {
      await key('Tab')
      assert.ok(await focused(clear))
      await key('Enter')
    }
    assert.equal(await filter.inputValue(), '')
    assert.ok(await focused(filter))
    assert.ok(await browser.getByText('README.md').isVisible())
    assert.deepEqual(await calls(), initial)
  }
  await key('ArrowDown')
  assert.ok(await focused(browser.getByRole('button', { name: 'src, folder' })))
  assert.deepEqual(errors, [])
})

test('listed counts follow local filtering without additional workspace reads', async t => {
  const { page, key, calls, errors } = await start(t, '', 320)
  const browser = await folders(page)
  await key('Control+Shift+o')
  const filter = browser.getByRole('searchbox')
  const count = browser.getByRole('status', { name: 'Entries shown' })
  await browser.getByText(/Partial listing/).waitFor()
  await page.waitForFunction(() => !document.querySelector('.reading-guide'))
  const initial = await calls()
  assert.equal(await count.innerText(), '2')
  await filter.fill('.md')
  assert.equal(await count.innerText(), '1 / 2')
  await key('ArrowDown')
  assert.ok(await focused(browser.getByRole('button', { name: 'README.md, file' })))
  await key('ArrowUp')
  assert.ok(await focused(filter))
  assert.deepEqual(await calls(), initial)
  assert.deepEqual(errors, [])
})
