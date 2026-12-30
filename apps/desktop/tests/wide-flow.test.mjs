import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad, launch, start } from './fixture.mjs'

async function expand({ key, click }) {
  await key('F8')
  await click('Diagram')
  await click('Flow')
  await click('Expand diagram')
}

async function checkLayout(page, across) {
  await page.waitForFunction(count =>
    document.querySelectorAll('.flow-route[data-across]').length === count, across)
  const flow = page.locator('.branch-flow')
  const problems = await flow.evaluate(panel => {
    const failures = []
    const buttons = [...panel.querySelectorAll('button')]
    if (panel.scrollWidth > panel.clientWidth) failures.push('horizontal overflow')
    for (const [i, button] of buttons.entries()) {
      const box = button.getBoundingClientRect()
      if (button.scrollWidth > button.clientWidth || button.scrollHeight > button.clientHeight)
        failures.push('clipped ' + button.innerText)
      for (const other of buttons.slice(i + 1)) {
        const b = other.getBoundingClientRect()
        if (box.left < b.right && box.right > b.left && box.top < b.bottom && box.bottom > b.top)
          failures.push(button.innerText + ' overlaps ' + other.innerText)
      }
    }
    for (const route of panel.querySelectorAll('.flow-route[data-across]')) {
      const curve = route.querySelector('.flow-curve')
      const end = curve.getPointAtLength(curve.getTotalLength()).matrixTransform(curve.getScreenCTM())
      const id = route.querySelector('button').getAttribute('aria-describedby')
      const target = document.getElementById(id).getBoundingClientRect()
      if (Math.abs(end.x - target.left + 5) > 1 || Math.abs(end.y - target.top - target.height / 2) > 1)
        failures.push('arrow misses ' + id)
    }
    return failures
  })
  assert.deepEqual(problems, [])
}

test('expanded sample fits the laptop viewport and keeps trace, details and keyboard focus on resize', async t => {
  const app = await start(t, '', 1050, { defaultLevel: 3, fontSize: 14 })
  const { page, editor, click, key, errors } = app
  await page.setViewportSize({ width: 1050, height: 680 })
  await click('Explore sample')
  await editor.waitFor(initialLoad)
  await expand(app)
  await checkLayout(page, 3)
  const flow = page.getByRole('region', { name: 'Branch flow for validateSession' })
  assert.ok(await flow.evaluate(el => el.scrollHeight <= el.clientHeight))
  assert.ok((await flow.locator('.flow-tree').boundingBox()).width > 850)
  assert.equal(await flow.locator('.flow-node').count(), 9)
  const no = await flow.getByRole('button', { name: /No · typeof expiry/ }).elementHandle()
  await no.press('Enter')
  await page.setViewportSize({ width: 340, height: 610 })
  await checkLayout(page, 0)
  assert.ok(await no.evaluate(el => el === document.activeElement && el.getAttribute('aria-pressed') === 'true'))
  assert.equal(await flow.locator('[aria-pressed=true]').count(), 3)
  const binding = await flow.getByRole('button', { name: /const expiry/ }).elementHandle()
  await binding.press('Space')
  await page.setViewportSize({ width: 1440, height: 860 })
  await checkLayout(page, 3)
  assert.ok(await binding.evaluate(el => el === document.activeElement && el.getAttribute('aria-expanded') === 'true'))
  await key(page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab')
  await key('Enter')
  await editor.locator('.cm-activeLine').filter({ hasText: 'const expiry = session.expiresAt' }).waitFor()
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  assert.deepEqual(errors, [])
})

test('a wide fork routes both choices to the right with large light-theme code', async t => {
  const app = await start(t, '', 1440, { defaultLevel: 3, fontSize: 24 }, { mode: 'light', light: {}, dark: {} })
  const { page, click, key, editor, errors } = app
  await page.setViewportSize({ width: 1440, height: 860 })
  await click('Explore sample')
  await editor.waitFor(initialLoad)
  await key('F8')
  await click('Next block')
  await click('Diagram')
  await click('Flow')
  await click('Expand diagram')
  await checkLayout(page, 2)
  const result = page.getByRole('button', { name: /return JSON.parse/ })
  assert.equal(await result.evaluate(el => getComputedStyle(el).fontSize), '24px')
  await result.click()
  await page.setViewportSize({ width: 700, height: 680 })
  await checkLayout(page, 0)
  assert.match(await page.locator('.branch-details code').innerText(), /return JSON.parse/)
  assert.deepEqual(errors, [])
})

test('two short guards read left to right and reflow beside their exits without losing the open step', async t => {
  const app = await launch(t, 'function price(user: User) {\n  if (!user) throw new Error("Missing user")\n  if (user.member) return discount(user)\n  return standard(user)\n}', 1050)
  const { page, click, errors } = app
  await expand(app)
  await click('if (!user), line 2')
  await checkLayout(page, 2)
  const [first, second] = await page.locator('.flow-condition button.flow-node').all()
  assert.ok((await first.boundingBox()).x < (await second.boundingBox()).x)
  assert.ok(await page.locator('.branch-flow').evaluate(flow =>
    [...flow.querySelectorAll('.flow-exit button')].every(button =>
      button.getBoundingClientRect().bottom <= flow.getBoundingClientRect().bottom)))
  await page.setViewportSize({ width: 900, height: 680 })
  await page.waitForFunction(() => document.querySelectorAll('.flow-route.yes[data-across]').length === 2)
  await checkLayout(page, 2)
  assert.ok((await first.boundingBox()).y < (await second.boundingBox()).y)
  assert.ok(await first.evaluate(el => el === document.activeElement && el.getAttribute('aria-expanded') === 'true'))
  assert.deepEqual(errors, [])
})
