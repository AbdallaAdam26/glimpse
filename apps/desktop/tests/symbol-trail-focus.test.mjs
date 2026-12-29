import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const text = `class CustomerAccountAuthorizationManager {
  resolveCustomerAccountPermissions() {
    function readApplicationConfiguration() {
      function calculateEffectiveAccessLevel() {
        return 12345
      }
    }
  }
}`
const settings = { defaultLevel: 4, fontSize: 14, symbolBreadcrumbs: true }

async function visible(button) {
  await button.page().waitForFunction(el => {
    const bar = el.parentElement.getBoundingClientRect()
    const rect = el.getBoundingClientRect()
    return rect.left >= bar.left - 1 && rect.right <= bar.right + 1
  }, await button.elementHandle())
  assert.ok(await button.evaluate(el => el.clientWidth >= 72 && el.clientHeight >= 24 &&
    document.documentElement.scrollWidth <= innerWidth))
}

test('resizing keeps the focused symbol visible and Escape restores the primary selection', async t => {
  const { page, key, editor, errors } = await launch(t, text, 1120, settings)
  await editor.getByText('12345').dblclick()
  const buttons = page.getByRole('navigation', { name: 'Symbol breadcrumbs' }).getByRole('button')
  await buttons.last().focus()
  await key('ArrowLeft')
  const nested = buttons.nth(2)
  for (const width of [320, 768, 1120, 320]) {
    await page.setViewportSize({ width, height: 540 })
    await visible(nested)
    assert.ok(await nested.evaluate(el => el === document.activeElement))
  }
  await key('Escape')
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  assert.equal(await page.evaluate(() => getSelection().toString()), '12345')
  await visible(buttons.last())
  assert.deepEqual(errors, [])
})

test('long names remain available by pointer and keyboard with exact jumps and Back', async t => {
  const { page, key, editor, errors } = await launch(t, text, 320, settings, { mode: 'light', dark: {}, light: {} })
  await editor.getByText('12345').click()
  const trail = page.getByRole('navigation', { name: 'Symbol breadcrumbs' })
  const buttons = trail.getByRole('button')
  const leaf = buttons.last()
  await leaf.hover()
  const tip = page.getByRole('tooltip')
  await tip.waitFor()
  assert.match(await tip.innerText(), /calculateEffectiveAccessLevel · function · Line 4/)
  await page.mouse.move(1, 400)
  await leaf.focus()
  for (const [action, index] of [['Home', 0], ['End', 3], ['Home', 0], ['ArrowRight', 1]]) {
    await key(action)
    const current = buttons.nth(index)
    await visible(current)
    assert.ok(await current.evaluate(el => el === document.activeElement))
    assert.equal(await tip.innerText(), await current.getAttribute('aria-label'))
    assert.ok(await tip.evaluate(el => el.getBoundingClientRect().right <= innerWidth))
  }
  await key('Enter')
  const line = editor.locator('.cm-activeLine')
  await line.getByText('resolveCustomerAccountPermissions', { exact: true }).waitFor()
  await tip.waitFor({ state: 'hidden' })
  await key('Alt+ArrowLeft')
  await line.getByText('12345').waitFor()
  await visible(leaf)
  assert.deepEqual(errors, [])
})
