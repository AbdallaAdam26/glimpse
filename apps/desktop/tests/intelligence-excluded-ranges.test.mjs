import assert from 'node:assert/strict'
import test from 'node:test'
import { mount } from './intelligence-fixture.mjs'
import { a, setup as workspaceFixture } from './pinFixture.mjs'

const path = '/project/private-file.ts'
const workspace = { id: 'project', relativePath: 'private-file.ts' }
const selected = 'function announce() {\n  publish(format("🌙"))\n}'
const text = [
  'import { publish } from "./private-module"',
  'const ignored = "🌿"',
  '/** Private documentation. */',
  selected,
  'function format(value) { return "private-body" + value }',
].join('\n').replaceAll('\n', '\r\n')

async function setup(t) {
  const page = await mount(t)
  await page.evaluate(({ path, text, workspace }) => {
    window.checks = []
    window.__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        checks.push({ command, args })
        throw new Error('Offline fixture')
      },
    }
    render({ workspace })
    select({ path, text, line: 4 })
  }, { path, text, workspace })
  const access = page.getByRole('button', { name: 'Review AI access' })
  const source = page.getByRole('button', { name: 'Review source' })
  const review = page.getByRole('region', { name: 'Source review' })
  const toggle = review.getByRole('button', { name: /Excluded same-file ranges/ })
  const list = review.getByRole('region', { name: 'Excluded same-file ranges' })
  return { page, access, source, review, toggle, list }
}

test('source review exposes only excluded range kinds and absolute line jumps in source order', async t => {
  const { page, access, source, review, toggle, list } = await setup(t)
  await page.setViewportSize({ width: 240, height: 550 })
  await access.press('Enter')
  assert.doesNotMatch(await page.locator('#context').textContent(), /Excluded same-file/)
  await source.press('Space')
  assert.equal(await review.getByLabel('Reviewed source').textContent(), selected)
  assert.equal(await toggle.count(), 1)
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await list.count(), 0)
  await page.keyboard.press('Tab')
  assert.ok(await review.locator('pre').evaluate(el => el === document.activeElement))
  await page.keyboard.press('Tab')
  assert.ok(await toggle.evaluate(el => el === document.activeElement))
  await page.keyboard.press('Enter')
  assert.match(await list.innerText(), /Preview context.*this review/)
  assert.doesNotMatch(await list.innerHTML(), /private|announce|publish|format|🌿|🌙/i)
  assert.deepEqual(await list.getByRole('button').allTextContents(), [
    'Import · L1', 'Documentation · L3', 'Local definition · L7',
  ])
  assert.ok(await review.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.deepEqual(await page.evaluate(() => jumps), [])
  for (const [kind, line] of [['Import', 1], ['Documentation', 3], ['Local definition', 7]]) {
    const jump = list.getByRole('button', { name: 'Jump to line ' + line + ' · ' + kind, exact: true })
    await page.keyboard.press('Tab')
    assert.ok(await jump.evaluate(el => el === document.activeElement))
    await page.keyboard.press('Space')
  }
  assert.deepEqual(await page.evaluate(() => jumps), [1, 3, 7])
  await page.keyboard.press('Escape')
  assert.ok(await toggle.evaluate(el => el === document.activeElement))
  assert.equal(await list.count(), 0)
  assert.equal(await review.getByLabel('Reviewed source').textContent(), selected)
  assert.deepEqual(await page.evaluate(() => checks), [{ command: 'explanation_preflight', args: { ...workspace, path } }])
  assert.equal(await page.evaluate(() => requests.length), 0)
})

test('invalid support or a changed primary before opening source suppresses all excluded jumps', async t => {
  const { page, access, source, review, toggle } = await setup(t)
  await page.evaluate(() => {
    const draw = window.render
    window.render = patch => {
      if (patch.block) window.selectedBlock = patch.block
      draw(patch)
    }
  })
  for (const kind of ['import', 'block']) {
    await page.evaluate(input => select(input), { path, text, line: 4 })
    await access.click()
    await page.evaluate(kind => {
      const range = selectedBlock.sourceRanges.find(range => range.kind === kind)
      if (kind === 'import') range.line++
      else range.to++
    }, kind)
    await source.click()
    assert.equal(await review.getByLabel('Reviewed source').textContent(), selected)
    assert.equal(await toggle.count(), 0)
    assert.equal(await review.getByRole('button').count(), 0)
  }
})

test('selection changes clear excluded ranges and local only removes the review', async t => {
  const { page, access, source, review, toggle, list } = await setup(t)
  await access.click()
  await source.click()
  await toggle.click()
  const old = await list.getByRole('button').first().elementHandle()
  await page.evaluate(input => select(input), { path, text, line: 7 })
  assert.equal(await review.count(), 0)
  await old.evaluate(button => button.click())
  assert.deepEqual(await page.evaluate(() => jumps), [])
  await access.click()
  await source.click()
  assert.equal(await toggle.count(), 0)
  await page.evaluate(() => render({ localOnly: true }))
  assert.equal(await access.count(), 0)
  assert.equal(await review.count(), 0)
})

test('F8 copy choices leave the reviewed block and excluded jumps unchanged', async t => {
  const { page, quick, editor, key, click, calls, errors } = await workspaceFixture(t)
  await page.evaluate(({ a, text }) => { window.files[a] = text }, { a, text })
  await quick(a)
  await editor.getByText('announce', { exact: true }).click()
  await key('F8')
  await click('Review AI access')
  await click('Review source')
  await click('Excluded same-file ranges (3)')
  const review = page.getByRole('region', { name: 'Source review' })
  const before = await calls()
  await click('Preview context')
  const copy = page.getByRole('region', { name: 'Context preview' })
  await copy.getByRole('checkbox', { name: /Local definition/ }).check()
  assert.match(await copy.getByLabel('Selected source').textContent(), /private-body/)
  assert.equal(await review.getByLabel('Reviewed source').textContent(), selected)
  assert.doesNotMatch(await review.innerHTML(), /private-body|private-module|Private documentation/)
  await review.getByRole('button', { name: 'Jump to line 7 · Local definition' }).press('Enter')
  assert.match(await editor.locator('.cm-activeLine').textContent(), /function format/)
  assert.deepEqual(await calls(), before)
  assert.deepEqual(errors, [])
})
