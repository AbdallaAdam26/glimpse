import assert from 'node:assert/strict'
import test from 'node:test'
import { setup, a, b } from './pinFixture.mjs'

async function openProject(t) {
  const app = await setup(t, 1100)
  const { page, quick } = app
  await quick(a)
  await page.evaluate(({ a, b }) => {
    const previous = window.__TAURI_INTERNALS__.invoke
    window.listings = []
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd !== 'list_workspace') return previous(cmd, args)
      window.listings.push(args)
      if (window.rejectList) throw 'No access'
      const paths = !args.relativePath ? ['src', 'tests'] : args.relativePath === 'src' ? [a] : [b]
      return { entries: paths.map(path => ({ name: path.split('/').at(-1), relativePath: path, directory: !args.relativePath })), truncated: false }
    }
  }, { a, b })
  const files = page.getByRole('navigation', { name: 'Project files' })
  const toggle = page.getByRole('button', { name: 'Project files' })
  const active = files.locator('[aria-current=page]')
  return { ...app, files, toggle, active }
}

test('project navigation is opt-in, scoped to one folder and stays open across files', async t => {
  const { page, files, active, key, toggle, opens, errors } = await openProject(t)
  assert.deepEqual(await page.evaluate(() => window.listings), [])
  await toggle.click()
  await active.waitFor()
  assert.deepEqual(await page.evaluate(() => window.listings), [{ id: 'project', relativePath: 'src' }])
  await active.click()
  assert.equal((await opens()).length, 1)
  await files.getByRole('button', { name: 'Parent folder' }).click()
  const filter = files.getByRole('searchbox')
  await filter.fill('tes')
  await files.getByRole('button', { name: 'tests' }).waitFor()
  await key('ArrowDown')
  await key('ArrowRight')
  await files.getByText('main.ts').click()
  await page.getByLabel('/project/' + b, { exact: true }).waitFor()
  await active.waitFor()
  assert.equal(await active.getAttribute('title'), b)
  await key('Control+b')
  await files.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})

test('project folder retries failed listings and yields to small windows and Context', async t => {
  const { page, files, active, key, toggle, errors } = await openProject(t)
  await page.evaluate(() => { window.rejectList = true })
  await key('Control+b')
  await files.getByRole('alert').waitFor()
  await page.evaluate(() => { window.rejectList = false })
  await files.getByRole('button', { name: 'Refresh files' }).click()
  await active.waitFor()
  await key('F8')
  await files.waitFor({ state: 'hidden' })
  await toggle.click()
  await active.waitFor()
  await page.setViewportSize({ width: 680, height: 540 })
  await toggle.waitFor({ state: 'hidden' })
  assert.equal(await files.count(), 0)
  await page.setViewportSize({ width: 1100, height: 650 })
  await active.waitFor()
  assert.deepEqual(errors, [])
})

test('cancelling a sidebar switch retains edits and returns focus to the requested file', async t => {
  const { page, files, editor, active, toggle, opens, errors } = await openProject(t)
  await page.keyboard.insertText('export ')
  const before = await editor.innerText()
  await toggle.click()
  await active.waitFor()
  await files.getByRole('button', { name: 'Parent folder' }).click()
  await files.getByText('tests').click()
  const target = files.getByText('main.ts')
  await target.click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.waitForFunction(() => document.activeElement?.getAttribute('title') === 'tests/main.ts')
  assert.equal(await editor.innerText(), before)
  assert.equal((await opens()).length, 1)
  assert.deepEqual(errors, [])
})

test('the desktop rail clears the title and yields to an inline toolbar at compact widths', async t => {
  const { page, files, active, toggle } = await openProject(t)
  await toggle.click()
  await active.waitFor()
  const bar = page.locator('.document-bar')
  const tools = bar.locator('[aria-controls=project-files], [aria-controls=outline], .notes-toggle')
  const rects = await tools.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().toJSON()))
  const title = await bar.boundingBox()
  const panel = await files.boundingBox()
  assert.equal(rects.length, 3)
  assert.ok(rects.every((r, i) => r.top >= title.y + title.height && r.right <= panel.x &&
    r.left === rects[0].left && (!i || r.top >= rects[i - 1].bottom)))
  await toggle.hover()
  const tip = await bar.getByRole('tooltip').boundingBox()
  assert.ok(tip.x > rects[0].right)
  await page.setViewportSize({ width: 939, height: 600 })
  await files.waitFor({ state: 'hidden' })
  const inline = await bar.getByRole('button', { name: 'Outline' }).boundingBox()
  assert.ok(inline.y < (await page.locator('.workspace').boundingBox()).y)
})
