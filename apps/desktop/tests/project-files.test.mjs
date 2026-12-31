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
      if (window.partial) return {
        entries: [{ name: 'other.ts', relativePath: 'src/other.ts', directory: false }], truncated: true,
      }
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
  assert.deepEqual(await page.evaluate(() => window.listings.map(item => item.relativePath)), ['', 'src'])
  await active.click()
  assert.equal((await opens()).length, 1)
  await files.getByText('tests').click()
  await files.locator('[data-path="tests/main.ts"]').click()
  await page.getByLabel('/project/' + b, { exact: true }).waitFor()
  await active.waitFor()
  assert.equal(await active.getAttribute('data-path'), b)
  await key('Control+b')
  await files.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})

test('project folder retries failed listings and yields to small windows and Context', async t => {
  const { page, files, active, key, toggle, errors } = await openProject(t)
  await page.evaluate(() => { window.rejectList = true })
  await key('Control+b')
  await files.getByRole('alert').waitFor()
  assert.equal(await files.getByRole('searchbox').count(), 0)
  await page.evaluate(() => { window.rejectList = false })
  await files.getByRole('button', { name: 'Refresh files' }).click()
  await active.waitFor()
  assert.equal(await files.getByRole('searchbox').count(), 0)
  await key('F8')
  await files.waitFor({ state: 'hidden' })
  await toggle.click()
  await active.waitFor()
  await page.setViewportSize({ width: 680, height: 540 })
  assert.ok(await toggle.isVisible())
  await page.waitForFunction(() => document.querySelector('#project-files')?.offsetWidth === 210)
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
  await files.locator('i[aria-label="Unsaved edits"]').waitFor()
  await files.getByText('tests').click()
  const target = files.locator('[data-path="tests/main.ts"]')
  await target.click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.waitForFunction(() => document.activeElement?.getAttribute('data-path') === 'tests/main.ts')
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
  await bar.getByRole('tooltip').waitFor()
  const tip = await bar.getByRole('tooltip').boundingBox()
  assert.ok(tip.x > rects[0].right)
  await page.setViewportSize({ width: 939, height: 600 })
  assert.ok(await files.isVisible())
  const inline = await bar.getByRole('button', { name: 'Outline' }).boundingBox()
  assert.ok(inline.y < (await page.locator('.workspace').boundingBox()).y)
})

test('project rows support the same keyboard boundaries and parent shortcut as Browse folder', async t => {
  const { files, key, toggle, active } = await openProject(t)
  await toggle.click()
  await active.focus()
  await key('Alt+ArrowUp')
  const focus = () => files.evaluate(node => node.ownerDocument.activeElement?.dataset.path)
  assert.equal(await focus(), 'src')
  await key('ArrowLeft')
  assert.equal(await active.count(), 0)
  await key('ArrowRight')
  await key('ArrowRight')
  assert.equal(await focus(), a)
  await key('End')
  assert.equal(await focus(), 'tests')
  await key('Home')
  assert.equal(await focus(), '')
  await files.getByTitle('Collapse all').click()
  assert.equal(await active.count(), 0)
  await files.getByTitle('Locate current file').click()
  assert.equal(await focus(), a)
})

test('typing searches unloaded folders and Escape restores the expanded tree', async t => {
  const { files, active, toggle, key, page, errors } = await openProject(t)
  await toggle.click()
  await active.focus()
  await key('t')
  const filter = files.getByRole('searchbox')
  await filter.fill('tests/')
  await files.locator('[data-path="tests/main.ts"]').waitFor()
  assert.equal(await active.count(), 0)
  await key('Escape')
  await active.waitFor()
  assert.equal(await filter.count(), 0)
  assert.equal(await files.locator('[data-path="tests"]').getAttribute('aria-expanded'), 'false')
  await key('Escape')
  assert.ok(await page.locator('.cm-content').evaluate(el => el === document.activeElement))
  assert.deepEqual(errors, [])
})

test('partial listings disclose limits and Quick Open remains available', async t => {
  const { page, files, toggle, key, errors } = await openProject(t)
  await page.evaluate(() => { window.partial = true })
  await toggle.click()
  await files.getByText('other.ts').waitFor()
  assert.ok(await files.getByText(/Partial listing/).isVisible())
  await key('Control+p')
  await page.getByRole('dialog', { name: 'Quick Open' }).waitFor()
  await key('Escape')
  assert.deepEqual(errors, [])
})

test('flat view, reveal, context menu and opt-in Git comparison', async t => {
  const { page, files, toggle, active, errors } = await openProject(t)
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.checkedPaths = []
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd !== 'compare_active_git') return invoke(cmd, args)
      window.checkedPaths.push(args.expectedPath)
      return { text: 'changed' }
    }
  })
  await toggle.click()
  await files.locator('header button').first().click()
  await files.getByRole('menuitemcheckbox', { name: 'Files' }).click()
  const other = files.locator('[data-path="tests/main.ts"]')
  await other.click({ button: 'right' })
  await files.getByText('Reveal in project').click()
  await files.getByText('tests', { exact: true }).waitFor()
  assert.deepEqual(await page.evaluate(() => window.checkedPaths), [])
  await active.click({ button: 'right' })
  await files.getByText('Check saved file against HEAD').click()
  await active.getByText('M', { exact: true }).waitFor()
  assert.deepEqual(await page.evaluate(() => window.checkedPaths), ['/project/src/main.ts'])
  assert.deepEqual(errors, [])
})

test('the project shortcut accepts typing immediately and a successful switch dismisses the drawer', async t => {
  const { page, files, key, active, errors } = await openProject(t)
  await page.setViewportSize({ width: 390, height: 540 })
  await key('Control+b')
  await active.waitFor()
  await key('t')
  await files.getByRole('searchbox').fill('tests/')
  await key('ArrowDown')
  await files.locator('[data-path="tests/main.ts"]').click()
  await page.getByLabel('/project/' + b, { exact: true }).waitFor()
  await files.waitFor({ state: 'hidden' })
  assert.deepEqual(errors, [])
})
