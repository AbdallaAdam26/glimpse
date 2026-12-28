import assert from 'node:assert/strict'
import test from 'node:test'
import { mount } from './intelligence-fixture.mjs'

const text = [
  'import { load } from "./data"',
  'function read(id) {',
  '  if (!id) return null',
  '  audit(id); trace(id)',
  '  return load(id)',
  '}',
].join('\r\n')

async function setup(t) {
  const page = await mount(t)
  const select = patch => page.evaluate(input => window.select(input), { text, line: 2, walkthrough: true, ...patch })
  const toggle = page.getByRole('button', { name: 'Walkthrough', exact: true })
  const region = page.getByRole('region', { name: 'Walkthrough', exact: true })
  const button = name => region.getByRole('button', { name, exact: true })
  const next = button('Next step')
  const previous = button('Previous step')
  const show = button('Show source')
  const code = region.locator('code')
  return { page, select, toggle, region, next, previous, show, code }
}

test('walkthrough shows one parser step in source order and only jumps on explicit activation', async t => {
  const { page, select, toggle, region, next, previous, show, code } = await setup(t)
  await select()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await page.locator('code').count(), 0)
  await toggle.press('Enter')
  assert.ok(await next.evaluate(el => el === document.activeElement))
  assert.match(await region.innerText(), /Local parser · Source order/)
  const step = async (index, line, description, excerpt) => {
    assert.equal(await code.count(), 1)
    assert.equal(await code.textContent(), excerpt)
    await region.getByText('Step ' + index + ' of 3', { exact: true }).waitFor()
    await region.getByText('L' + line, { exact: true }).waitFor()
    await region.getByText(description, { exact: true }).waitFor()
  }
  await step(1, 3, 'Guard condition · Return', 'if (!id) return null')
  assert.ok(await previous.isDisabled())
  await page.keyboard.press('ArrowRight')
  await step(2, 4, '2 calls', 'audit(id); trace(id)')
  await next.press('Enter')
  await step(3, 5, 'Return · Call to load', 'return load(id)')
  assert.ok(await next.isDisabled())
  await page.keyboard.press('ArrowDown')
  assert.equal(await code.textContent(), 'return load(id)')
  await page.keyboard.press('ArrowUp')
  await step(2, 4, '2 calls', 'audit(id); trace(id)')
  await previous.press('Space')
  assert.equal(await code.textContent(), 'if (!id) return null')
  await show.focus()
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Shift+Home')
  assert.equal(await code.textContent(), 'audit(id); trace(id)')
  await page.keyboard.press('Home')
  assert.equal(await code.textContent(), 'if (!id) return null')
  await page.keyboard.press('End')
  assert.ok(await show.evaluate(el => el === document.activeElement))
  assert.deepEqual(await page.evaluate(() => [jumps, requests]), [[], []])
  await page.keyboard.press('Enter')
  assert.deepEqual(await page.evaluate(() => jumps), [5])
})

test('dismissal, replacement, stale snapshots and unsaved edits clear the active step', async t => {
  const { page, select, toggle, region, next, code } = await setup(t)
  await select()
  await toggle.press('Space')
  await next.click()
  await page.keyboard.press('Escape')
  assert.equal(await region.count(), 0)
  assert.ok(await toggle.evaluate(el => el === document.activeElement))
  await toggle.click()
  assert.equal(await code.textContent(), 'if (!id) return null')
  await next.click()
  await select()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.click()
  await next.click()
  await select({ text: text.replace('audit', 'check'), revision: 1 })
  assert.equal(await region.count(), 0)
  await toggle.click()
  assert.equal(await code.textContent(), 'if (!id) return null')
  await next.click()
  assert.equal(await code.textContent(), 'check(id); trace(id)')
  await page.evaluate(text => render({ text }), text)
  assert.equal(await toggle.count(), 0)
  await page.evaluate(text => render({ text }), text.replace('audit', 'check'))
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await page.evaluate(() => render({ path: 'other.ts' }))
  assert.equal(await toggle.count(), 0)
  assert.deepEqual(await page.evaluate(() => jumps), [])
})

test('partial blocks and several facts on just one line have no walkthrough', async t => {
  const { page, select } = await setup(t)
  for (const input of [
    '\nfunction read() { audit(); return load() }',
    '/** ' + 'x'.repeat(810) + ' */\nfunction read() {\n  audit()\n  return load()\n}',
  ]) {
    await select({ text: input })
    assert.equal(await page.locator('#context').innerHTML(), '')
  }
})

test('bounded excerpts stay inert at narrow widths and the final step stops at twelve', async t => {
  const { page, select, region, toggle, code, show } = await setup(t)
  await page.setViewportSize({ width: 230, height: 560 })
  await page.evaluate(() => document.documentElement.style.setProperty('--glimpse-font-size', '22px'))
  const calls = Array.from({ length: 14 }, (_, index) => '  work(' + index + ')')
  await select({ text: ['','function read() {', '  log("<img src=https://invalid.example/>" + "' +
    'x'.repeat(220) + '")', ...calls, '}'].join('\n') })
  await toggle.click()
  assert.ok((await code.textContent()).includes('<img'))
  assert.match(await region.innerText(), /12-step limit/)
  assert.ok((await code.textContent()).length <= 160)
  assert.equal(await region.locator('img, a, iframe').count(), 0)
  assert.ok(await page.locator('#context').evaluate(el => el.scrollWidth <= el.clientWidth))
  await show.press('End')
  await region.getByText('Step 12 of 12').waitFor()
  assert.equal(await code.textContent(), 'work(10)')
  await show.click()
  assert.deepEqual(await page.evaluate(() => jumps), [14])
})
