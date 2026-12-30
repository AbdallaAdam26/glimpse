import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'
import { a, focused, setup as workspace } from './pinFixture.mjs'
import { setup as notes } from './notesFixture.mjs'

const source = 'class TokenValidator {\n  validateSession(cookie: string) {\n    return cookie\n  }\n}'
const settings = { defaultLevel: 4, fontSize: 14, symbolBreadcrumbs: true }
const order = ['Outline', 'Context', 'Notes', 'History', 'Folder', 'Reading', 'Commands']

async function layout(page, width) {
  await page.setViewportSize({ width, height: 600 })
  const bar = page.locator('.filebar')
  assert.ok(await bar.evaluate(el => {
    const buttons = [...el.querySelectorAll(':scope > button')].filter(node => node.offsetWidth)
    const rects = buttons.map(node => node.getBoundingClientRect())
    return el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth &&
      rects.every((r, i) => r.left >= 0 && r.right <= innerWidth && r.width >= 24 && r.height >= 24 &&
        r.bottom <= innerHeight && rects.slice(0, i).every(other =>
          r.left >= other.right || r.right <= other.left || r.top >= other.bottom || r.bottom <= other.top)) && el.clientHeight <= (innerWidth >= 768 ? 52 : 80)
  }), 'header at ' + width)
  assert.ok(await bar.locator('.filepath strong').evaluate(el => el.scrollWidth <= el.clientWidth))
}

test('workspace tools keep their order, labels, shortcuts and visible focus across widths', async t => {
  const { page, quick, key, editor, errors } = await workspace(t, 1120)
  await page.evaluate(({ a, source }) => { window.files[a] = source }, { a, source })
  await quick(a)
  const bar = page.locator('.filebar')
  const button = name => bar.getByRole('button', { name, exact: true })
  const hint = bar.getByRole('tooltip')
  assert.equal(await button('Context').innerText(), 'Context')
  assert.equal(await bar.locator('.file-tool svg[aria-hidden=true]').count(), 6)
  for (const width of [1120, 768, 320]) {
    await layout(page, width)
    if (width >= 940) {
      await button('Folder').focus()
      await key('Tab')
      assert.ok(await focused(button('Project files')))
      await key('Tab')
      assert.ok(await focused(bar.locator('.path-trigger')))
    }
    await button('Outline').focus()
    for (const name of order.filter(name => width < 940 || name !== 'Folder')) {
      if (name !== 'Outline') await key('Tab')
      assert.ok(await focused(button(name)), name)
      assert.match(await hint.innerText(), new RegExp(name))
      if (name === 'Notes') assert.match(await hint.innerText(), /F9/)
      if (name === 'Context') assert.match(await hint.innerText(), /F8/)
      if (name === 'Folder') assert.match(await hint.innerText(), /Ctrl\+Shift\+O|⇧⌘O/)
      assert.ok(await hint.evaluate(el => {
        const rect = el.getBoundingClientRect()
        return rect.left >= 0 && rect.right <= innerWidth && rect.bottom <= innerHeight
      }))
    }
    await key('Escape')
    await hint.waitFor({ state: 'hidden' })
  }
  await button('Reading').hover()
  assert.equal(await hint.innerText(), 'Reading settings')
  await button('Reading').click()
  await page.getByRole('dialog', { name: 'Reading settings' }).waitFor()
  assert.equal(await hint.count(), 0)
  await key('Escape')
  assert.ok(await focused(button('Reading')))
  await button('Context').press('Enter')
  assert.equal(await button('Context').getAttribute('aria-expanded'), 'true')
  await key('Escape')
  assert.ok(await focused(editor))
  assert.deepEqual(errors, [])
})

for (const locked of [false, true]) {
  test('nested breadcrumbs fit the ' + (locked ? 'read-only' : 'dirty') + ' file bar', async t => {
    const { page, key, editor, status, errors } = await start(t, source, 1120, settings, undefined, locked)
    await page.evaluate(() => { window.next.path = '/project/src/middleware.ts' })
    await key('Control+o')
    await editor.getByText('validateSession', { exact: true }).click()
    if (!locked) {
      await key('End')
      await page.keyboard.insertText(' ')
      await status('Unsaved')
    }
    const crumb = page.getByRole('navigation', { name: 'Symbol breadcrumbs' }).getByText('validateSession')
    await crumb.waitFor()
    for (const width of [1120, 768, 540, 375, 320]) {
      await layout(page, width)
      assert.ok(await crumb.evaluate(el => el.scrollWidth <= el.clientWidth), String(width))
    }
    assert.equal(await editor.getAttribute('contenteditable'), String(!locked))
    assert.deepEqual(errors, [])
  })
}

test('Notes keeps its selected state and draft indicator without shifting tools', async t => {
  const { page, body, add, errors } = await notes(t, 320)
  const button = page.getByRole('button', { name: 'Notes', exact: true })
  const before = await button.boundingBox()
  await button.press('Enter')
  await add.click()
  assert.equal(await button.getAttribute('data-status'), 'clean')
  await body.fill('Keep this note')
  assert.equal(await button.getAttribute('aria-expanded'), 'true')
  await button.click()
  assert.equal(await button.getAttribute('aria-expanded'), 'false')
  assert.equal(await button.getAttribute('data-status'), 'draft')
  assert.equal(await button.evaluate(el => getComputedStyle(el, '::after').width), '5px')
  assert.deepEqual(await button.boundingBox(), before)
  await page.mouse.move(0, 120)
  await button.hover()
  assert.match(await page.getByRole('tooltip').innerText(), /Notes · F9 · Unsaved draft/)
  await button.click()
  assert.equal(await body.inputValue(), 'Keep this note')
  assert.deepEqual(errors, [])
})

test('plain text shares the header with Find and edit history without losing focus on resize', async t => {
  const { page, key, click, editor, status, errors } = await start(t, 'first\n  middle\nlast', 1100)
  await page.evaluate(() => { window.next.path = '/tmp/notes-for-the-next-release.txt' })
  await key('Control+o')
  await editor.waitFor()
  const bar = page.locator('.document-bar')
  const tools = bar.getByRole('group', { name: 'Editor actions' })
  const find = tools.getByRole('button', { name: 'Find', exact: true })
  assert.equal(await page.getByRole('button', { name: 'Outline', exact: true }).count(), 0)
  assert.equal(await page.locator('.workspace .glimpse-tools').count(), 0)
  const originalFind = await find.boundingBox()
  await page.keyboard.insertText('!')
  await status('Unsaved')
  assert.deepEqual(await find.boundingBox(), originalFind)
  await find.focus()
  for (const width of [1100, 940, 720, 600, 599, 337, 320, 961]) {
    await page.setViewportSize({ width, height: 520 })
    await page.waitForFunction(() => !!document.querySelector('.file-more') === (innerWidth <= 336))
    assert.ok(await find.evaluate(el => document.activeElement === el))
    assert.ok(await bar.evaluate(el => {
      const path = el.querySelector('.filepath').getBoundingClientRect()
      const tools = el.querySelector('.glimpse-tools').getBoundingClientRect()
      return el.scrollWidth <= el.clientWidth && path.right <= tools.left && tools.right <= innerWidth &&
        tools.bottom <= el.getBoundingClientRect().bottom && path.width > 80
    }), String(width))
  }
  await page.setViewportSize({ width: 320, height: 520 })
  const more = bar.getByRole('button', { name: 'More', exact: true })
  await more.waitFor()
  const tab = page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab'
  await key(tab)
  assert.ok(await focused(more))
  const anchor = await more.boundingBox()
  const path = await bar.locator('.path-trigger strong').boundingBox()
  assert.ok(path.width >= 72 && path.y + path.height <= anchor.y)
  await key('Enter')
  const group = bar.getByRole('group', { name: 'More file actions' })
  await group.waitFor()
  const menu = await group.boundingBox()
  const history = await group.getByRole('button', { name: 'History' }).boundingBox()
  assert.ok(menu.width - history.width <= 12)
  assert.ok(menu.x <= anchor.x + anchor.width && menu.y >= anchor.y + anchor.height)
  await key('Escape')
  assert.ok(await focused(more))
  await find.focus()
  await key('Escape')
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  await click('Undo')
  await status('Saved')
  await click('Redo')
  await status('Unsaved')
  await click('Find')
  await page.locator('.cm-search input').first().waitFor()
  await key('Escape')
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  assert.deepEqual(errors, [])
})
