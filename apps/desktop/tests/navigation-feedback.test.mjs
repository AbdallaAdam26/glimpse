import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad, start } from './fixture.mjs'
import { symbolWorkspace } from './workspaceSymbolFixture.mjs'

async function hover(page, control, surface = control) {
  const background = () => surface.evaluate(el => getComputedStyle(el).backgroundColor)
  await page.mouse.move(1, 160)
  const idle = await background()
  const bounds = await control.boundingBox()
  await control.hover()
  assert.notEqual(await background(), idle)
  assert.deepEqual(await control.boundingBox(), bounds)
}

for (const mode of ['light', 'dark']) {
  test(mode + ' launch, active overflow and command search give stable pointer feedback', async t => {
    const { page, click, key, editor, errors } = await start(t, 'const x = 1', 320, undefined, { mode, light: {}, dark: {} })
    const open = page.getByRole('button', { name: /Open file/ })
    await hover(page, open)
    await open.click()
    await editor.waitFor(initialLoad)
    await click('File menu')
    await hover(page, page.getByRole('button', { name: 'File menu', exact: true }))
    await hover(page, page.getByRole('button', { name: 'History', exact: true }))
    await key('Escape')
    await click('Commands')
    const input = page.getByRole('combobox', { name: 'Search commands' })
    await hover(page, input, page.locator('.picker-search'))
    await input.fill('zzz-no-such-command')
    await page.getByText('No matches', { exact: true }).waitFor()
    assert.doesNotMatch(await page.locator('.picker-footer').innerText(), /Navigate|Select/)
    await input.fill('Open')
    assert.match(await page.locator('.picker-footer').innerText(), /Enter Select/)
    await key('Escape')
    assert.deepEqual(errors, [])
  })
}

test('workspace filters provide feedback without moving the search field', async t => {
  const { page, dialog, input, key } = await symbolWorkspace(t, [], 360)
  await key('Control+k')
  await page.getByRole('combobox').fill('Find Workspace Symbols')
  await key('Enter')
  await input.waitFor()
  await hover(page, dialog.getByLabel('Kind'))
  await hover(page, dialog.getByLabel('Path contains'))
})
