import assert from 'node:assert/strict'
import test from 'node:test'
import { a, setup } from './pinFixture.mjs'

async function project(t) {
  const app = await setup(t, 1100)
  await app.quick(a)
  const rail = app.page.getByRole('navigation', { name: 'Workspace tools' })
  const tool = name => rail.getByRole('button', { name, exact: true })
  return { ...app, rail, tool }
}

test('the rail keeps its geometry through hover, selection and dismissal', async t => {
  const { page, rail, tool } = await project(t)
  const structure = tool('Structure')
  const box = await structure.boundingBox()
  assert.equal((await rail.boundingBox()).width, 32)
  assert.equal(box.width, 28)
  assert.equal(box.height, 28)
  assert.equal((await structure.locator('svg').boundingBox()).width, 16)
  assert.equal((await tool('Related files').boundingBox()).y - box.y, 30)
  const color = () => structure.evaluate(el => getComputedStyle(el).backgroundColor)
  const rest = await color()
  await structure.hover()
  const hint = page.getByRole('tooltip')
  await hint.waitFor()
  assert.ok((await hint.boundingBox()).x > box.x + box.width)
  const hover = await color()
  assert.notEqual(rest, hover)
  await structure.click()
  await page.mouse.move(500, 300)
  assert.equal(await structure.getAttribute('aria-expanded'), 'true')
  assert.notEqual(await color(), hover)
  assert.notEqual(await color(), rest)
  assert.deepEqual(await structure.boundingBox(), box)
  await structure.click()
  assert.equal(await structure.getAttribute('aria-expanded'), 'false')
  await page.setViewportSize({ width: 939, height: 550 })
  await rail.waitFor({ state: 'hidden' })
  await page.getByRole('button', { name: 'Outline', exact: true }).waitFor()
})

test('rail shortcuts open the requested tools directly', async t => {
  const { page, tool, key, errors } = await project(t)
  for (const [name, title] of [
    ['Project search', 'Find in Files'],
    ['Related files', 'Related tests or source'],
    ['More tools', 'More tools'],
    ['Git comparison', 'Git'],
    ['Local history', 'Local revisions'],
  ]) {
    await tool(name).click()
    const dialog = page.getByRole('dialog', { name: title, exact: true })
    await dialog.waitFor()
    if (name === 'More tools') {
      await key('Enter')
      await page.getByRole('dialog', { name: 'Quick Open' }).waitFor()
    }
    await key('Escape')
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
  }
  assert.deepEqual(errors, [])
})
