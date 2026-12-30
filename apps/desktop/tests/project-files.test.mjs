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
  assert.deepEqual(await page.evaluate(() => window.listings), [{ id: 'project', relativePath: 'src' }])
  await active.click()
  assert.equal((await opens()).length, 1)
  await files.getByRole('button', { name: 'Parent folder' }).click()
  const filter = files.getByRole('searchbox')
  const surface = () => filter.evaluate(node => getComputedStyle(node.parentElement).backgroundColor)
  const idle = await surface()
  await filter.hover()
  assert.notEqual(await surface(), idle)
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
  assert.equal(await files.getByRole('searchbox').count(), 0)
  await page.evaluate(() => { window.rejectList = false })
  await files.getByRole('button', { name: 'Refresh files' }).click()
  await active.waitFor()
  assert.ok(await files.getByRole('searchbox').evaluate(el => el === document.activeElement))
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
  await bar.getByRole('tooltip').waitFor()
  const tip = await bar.getByRole('tooltip').boundingBox()
  assert.ok(tip.x > rects[0].right)
  await page.setViewportSize({ width: 939, height: 600 })
  await files.waitFor({ state: 'hidden' })
  const inline = await bar.getByRole('button', { name: 'Outline' }).boundingBox()
  assert.ok(inline.y < (await page.locator('.workspace').boundingBox()).y)
})

test('project rows support the same keyboard boundaries and parent shortcut as Browse folder', async t => {
  const { files, key, toggle, active } = await openProject(t)
  await toggle.click()
  await active.focus()
  await key('Alt+ArrowUp')
  const filter = files.getByRole('searchbox')
  const focused = () => files.evaluate(node => node.ownerDocument.activeElement?.title)
  await files.getByText('tests').waitFor()
  assert.ok(await filter.evaluate(node => document.activeElement === node))
  await key('ArrowDown')
  await key('End')
  assert.equal(await focused(), 'tests')
  await key('Home')
  assert.equal(await focused(), 'src')
  await key('ArrowRight')
  await active.waitFor()
  await filter.fill('main')
  await key(await filter.evaluate(() => navigator.platform.includes('Mac')) ? 'Meta+ArrowLeft' : 'Home')
  assert.equal(await filter.evaluate(node => node.selectionStart), 0)
})

test('Escape clears project search and then focuses the editor without hiding files', async t => {
  const { files, toggle, active, key, page, errors } = await openProject(t)
  await toggle.click()
  await active.waitFor()
  const filter = files.getByRole('searchbox')
  await filter.fill('nothing')
  await key('Escape')
  assert.equal(await filter.inputValue(), '')
  assert.ok(await filter.evaluate(el => el === document.activeElement))
  await key('Escape')
  assert.ok(await page.locator('.cm-content').evaluate(el => el === document.activeElement))
  assert.ok(await active.isVisible())
  assert.deepEqual(errors, [])
})

test('a partial folder distinguishes an unlisted file from a missing one', async t => {
  const { page, files, toggle, key, errors } = await openProject(t)
  await page.evaluate(() => { window.partial = true })
  await toggle.click()
  const filter = files.getByRole('searchbox')
  await files.getByText('other.ts').waitFor()
  await filter.fill('main.ts')
  assert.match(await files.getByRole('status').innerText(), /No matches in this listing.*Quick Open/s)
  await key('Control+p')
  await page.getByRole('dialog', { name: 'Quick Open' }).waitFor()
  await key('Escape')
  assert.equal(await filter.inputValue(), 'main.ts')
  await filter.fill('other')
  assert.ok(await files.getByText('other.ts').isVisible())
  assert.ok(await files.getByText('Partial listing').isVisible())
  assert.deepEqual(errors, [])
})
