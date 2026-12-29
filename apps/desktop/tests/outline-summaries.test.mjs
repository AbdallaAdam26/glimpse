import assert from 'node:assert/strict'
import test from 'node:test'
import { start } from './fixture.mjs'
import { openReferenceWorkspace } from './referenceFixture.mjs'

const outline = page => page.getByRole('group', { name: 'Symbols and line ranges' })
const focused = item => item.evaluate(node => node === document.activeElement)

test('320px sample Outline keeps symbol names, hints and keyboard jumps local', async t => {
  const { page, editor, click, key, errors } = await start(t, '', 320, { defaultLevel: 3, fontSize: 14 })
  await page.waitForFunction(() => window.closeRequest)
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.sampleCalls = []
    window.__TAURI_INTERNALS__.invoke = (command, args) => {
      window.sampleCalls.push(command)
      return invoke(command, args)
    }
  })
  await click('Explore sample')
  const widgets = editor.locator('.glimpse-file-summary')
  await widgets.nth(2).waitFor()
  const sentences = await widgets.allTextContents()
  await key('F6')
  await key('1')
  const list = outline(page)
  const summaries = list.locator('span.glimpse-outline-summary')
  await summaries.nth(2).waitFor()
  assert.deepEqual(await summaries.allTextContents(), sentences)
  assert.equal(await list.getByRole('button').count(), 3)
  for (const name of ['function requireAuth 1–4', 'function validateSession 6–13', 'function readCache 15–19']) {
    assert.equal(await list.getByRole('button', { name, exact: true }).count(), 1)
  }
  assert.ok(await list.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  assert.deepEqual(await summaries.evaluateAll(rows => rows.map(row =>
    getComputedStyle(row, '::before').content.includes('△'))), [false, false, true])
  await key('ArrowDown')
  const cache = list.getByRole('button', { name: 'function readCache 15–19' })
  assert.ok(await focused(cache))
  const description = await cache.getAttribute('aria-description')
  assert.equal(description, await summaries.last().getAttribute('title'))
  assert.ok(description.startsWith(sentences[2]))
  assert.match(description, /Trade-off on line 18.*SyntaxError/)
  await key('Enter')
  await page.locator('.glimpse-editor[data-reading-level="4"]').waitFor()
  assert.ok(await focused(editor))
  assert.match(await editor.locator('.cm-activeLine').innerText(), /function readCache/)
  assert.equal(await page.getByRole('complementary', { name: 'Context' }).count(), 0)
  await click('Close sample')
  await page.getByRole('heading', { level: 1 }).waitFor()
  assert.deepEqual(await page.evaluate(() => window.sampleCalls), [])
  assert.deepEqual(errors, [])
})

test('workspace Outline toggles eligible summaries without moving the caret or reopening the file', async t => {
  const source = 'class Options {}\nexport function answer() { return 42 }\nexport function other() { return 7 }'
  const { page, editor, calls, key, click, errors } = await openReferenceWorkspace(t, 1024, 'src/value.ts', source)
  const before = await calls()
  const list = outline(page)
  const summaries = list.locator('.glimpse-outline-summary')
  const palette = page.getByRole('dialog', { name: 'Command palette' })
  async function toggle(label) {
    await key('Control+k')
    await palette.getByRole('combobox').fill(label)
    await palette.getByRole('option').first().getByText(label, { exact: true }).waitFor()
    await key('Enter')
    await palette.waitFor({ state: 'hidden' })
  }

  await key('ArrowDown')
  await key('Home')
  await key('ArrowRight')
  await key('F6')
  await key('1')
  const answer = list.getByRole('button', { name: 'function answer 2', exact: true })
  await answer.waitFor()
  assert.equal(await answer.getAttribute('aria-current'), 'true')
  assert.equal(await summaries.count(), 0)
  await toggle('Show file summaries')
  await summaries.nth(1).waitFor()
  assert.deepEqual(await summaries.allTextContents(), ['Returns 42.', 'Returns 7.'])
  const options = list.getByRole('button', { name: 'class Options 1', exact: true })
  assert.equal(await options.count(), 1)
  assert.equal(await options.locator('.glimpse-outline-summary').count(), 0)
  await toggle('Hide file summaries')
  await summaries.first().waitFor({ state: 'detached' })
  assert.equal(await answer.getAttribute('aria-current'), 'true')
  await click('Source')
  await key('Escape')
  assert.ok(await focused(editor))
  await key('Shift+ArrowRight')
  await page.waitForFunction(() => getSelection().toString() === 'x')
  assert.match(await editor.locator('.cm-activeLine').innerText(), /function answer/)
  assert.deepEqual(await calls(), before)
  assert.deepEqual(errors, [])
})

test('Outline descriptions stay available when hints are off and clicking a sentence opens Source', async t => {
  const { page, editor, key, click, errors } = await start(t, '', 980,
    { defaultLevel: 3, fontSize: 14, tradeoffHints: false })
  await click('Explore sample')
  await editor.waitFor()
  await key('F6')
  await key('1')
  const cache = outline(page).getByRole('button', { name: 'function readCache 15–19', exact: true })
  const sentence = cache.locator('.glimpse-outline-summary')
  await sentence.waitFor()
  assert.match(await sentence.innerText(), /JSON.parse/)
  assert.equal(await cache.getAttribute('aria-description'), await sentence.textContent())
  assert.equal(await sentence.getAttribute('data-tradeoff'), null)
  await sentence.click()
  await page.locator('.glimpse-editor[data-reading-level="4"]').waitFor()
  assert.ok(await focused(editor))
  assert.match(await editor.locator('.cm-activeLine').innerText(), /function readCache/)
  assert.equal(await page.getByRole('complementary', { name: 'Context' }).count(), 0)
  assert.deepEqual(errors, [])
})
