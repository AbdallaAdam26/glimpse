import assert from 'node:assert/strict'
import { toolbarChecks } from './toolbarChecks.mjs'
import { densitySelectionChecks } from './densitySelectionChecks.mjs'

export async function readingChecks(t, page, { mount, click, latest, sample, selection, key }) {
  await toolbarChecks(t, page, { mount, sample, key })
  await densitySelectionChecks(t, page, { mount, selection, key, click })
  const body = page.locator('.cm-content')
  const level = () => page.locator('.glimpse-editor').getAttribute('data-reading-level')
  const open = (text, path, initialLevel) => mount(text, path, 1, false, initialLevel)
  const documented = [
    '/**', ' * Read an entry. More detail.', ' * @param id Cache key', ' */',
    'export function read(id: string) {', '  const db = cache', '  const trace = true',
    '  if (!id) return null', '  const extra = 1', '  const entry = await db.get(id)',
    '  const debug = false', '  return entry', '}', 'const square = (x: number) => x * x',
  ].join('\r\n')

  await t.test('outline, documented signatures, structural preview and exact source', async () => {
    await open(documented, 'documented.ts', 1)
    const rows = page.locator('.glimpse-symbols button')
    await rows.first().waitFor()
    assert.deepEqual(await rows.locator('span').allTextContents(), ['read', 'square'])
    assert.equal(await rows.first().locator('small').last().textContent(), '5–13')
    assert.equal(await body.isVisible(), false)
    await key('2')
    assert.equal(await level(), '2')
    assert.equal(await page.locator('.glimpse-doc').textContent(), 'Read an entry.')
    assert.match(await body.innerText(), /export function read\(id: string\)/)
    assert.doesNotMatch(await body.innerText(), /More detail|db.get|x \* x/)
    await key('3')
    const preview = await body.innerText()
    assert.match(preview, /lines 6–7/)
    assert.match(preview, /if \(!id\) return null/)
    assert.match(preview, /await db.get/)
    assert.match(preview, /return entry/)
    assert.doesNotMatch(preview, /trace|debug|extra/)
    await key('4')
    assert.match(await body.innerText(), /More detail/)
    assert.equal(await page.evaluate(() => foldCount()), 0)
    assert.equal(await latest(), undefined)
  })

  await t.test('range labels move with source edits and nested symbols open at their real line', async () => {
    await open(sample, 'ranges.ts', 3)
    assert.match(await body.innerText(), /lines 4–5/)
    await page.evaluate(() => view.dispatch({ changes: { from: 0, insert: '\n\n' } }))
    assert.match(await body.innerText(), /lines 6–7/)
    await click('Summary')
    assert.match(await body.innerText(), /lines 4–8/)
    await click('Undo')
    assert.match(await body.innerText(), /lines 2–6/)
    await open('function outer() {\n  function inner() {\n    return 1\n  }\n}', 'inside.ts', 2)
    await click('Symbol outline')
    await page.locator('.glimpse-symbols button').filter({ hasText: 'inner' }).click()
    assert.equal(await level(), '4')
    assert.equal(await page.evaluate(() => view.hasFocus && view.state.selection.main.head === view.state.doc.line(2).from), true)
    assert.equal(await latest(), undefined)
  })

  await t.test('reading levels keep a visible anchor at the same viewport row', async () => {
    await open(sample.repeat(60), 'scroll.ts', 4)
    await page.evaluate(() => {
      view.dom.closest('.glimpse-editor').style.height = '360px'
      jump({ line: 214, requestId: 1 })
    })
    const row = () => page.evaluate(() => {
      const { head } = view.state.selection.main
      return view.lineBlockAt(head).top - view.scrollDOM.scrollTop
    })
    const settle = () => page.evaluate(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))))
    await settle()
    const start = await row()
    assert.ok(start > 0 && start < 310)
    await key('F6')
    for (const number of ['2', '1', '3', '4']) {
      await key(number)
      await settle()
      if (number !== '1') assert.ok(Math.abs(await row() - start) < 4, 'shifted at level ' + number + ' from ' + start + ' to ' + await row())
    }
  })

  await t.test('same-line documentation and bodies reveal independently without entering undo', async () => {
    const original = '/** A real note. Second sentence. */ function run() { return 1 }'
    await open(original, 'inline.js', 2)
    await page.locator('.glimpse-fold').click()
    assert.match(await body.innerText(), /return 1/)
    assert.doesNotMatch(await body.innerText(), /Second sentence/)
    await page.locator('.glimpse-doc').click()
    assert.equal(await body.innerText(), original)
    assert.equal(await page.getByRole('button', { name: 'Undo', exact: true }).count(), 0)
    await page.evaluate(() => view.focus())
    await key('ControlOrMeta+z')
    assert.equal(await latest(), undefined)
  })

  await t.test('multiline JSX arrows show exact gaps, with no invented documentation', async () => {
    await open([
      'const App = () => (', '  <main>', '    <Header />', '    <Content />',
      '    <Aside />', '    <Footer />', '  </main>', ')',
    ].join('\n'), 'arrow.tsx', 2)
    assert.equal(await page.locator('.glimpse-doc').count(), 0)
    assert.doesNotMatch(await body.innerText(), /Header/)
    await click('Preview')
    assert.match(await body.innerText(), /lines 4–6/)
    assert.match(await body.innerText(), /Header/)
    await key('4')
    assert.match(await body.innerText(), /Content/)
    assert.equal(await latest(), undefined)
  })

  await t.test('long files finish previewing and a newer source request wins', async () => {
    const long = sample + 'void 0;\n'.repeat(16000) + sample
    await open(long, 'tail.ts', 3)
    await page.waitForFunction(() => foldCount() === 2, null, { timeout: 1800 })
    await mount(long, 'manual.ts', 1, true, 2)
    await page.locator('.glimpse-fold').first().click()
    await page.waitForFunction(() => outlines.at(-1)?.length === 2)
    assert.equal(await page.locator('.glimpse-fold').count(), 0)
    await mount(long, 'editing.ts', 1, true, 2)
    await page.evaluate(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'let x = 1' } }))
    assert.equal(await latest(), undefined)
    assert.equal(await page.evaluate(() => foldCount()), 0)
    await page.evaluate(() => view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: 'let x = 1' } }))
    assert.equal(await latest(), 'let x = 1')
    assert.equal(await page.evaluate(() => foldCount()), 0)
    await open(long, 'next.ts', 2)
    await click('Source')
    await click('Symbol outline')
    await page.locator('.glimpse-symbols button').nth(1).waitFor()
    assert.equal(await page.evaluate(() => foldCount()), 0)
    assert.equal(await latest(), undefined)
  })

  await t.test('digits only navigate with reading focus and the default is mount-only', async () => {
    await open(sample, 'keys.ts', 4)
    await open(sample, 'keys.ts', 2)
    assert.equal(await level(), '4')
    await body.focus()
    await page.keyboard.type('1234')
    await page.waitForFunction(() => changes.at(-1)?.startsWith('1234'))
    assert.equal(await level(), '4')
    await key('F6')
    await key('2')
    assert.equal(await level(), '2')
    await key('Escape')
    assert.equal(await page.evaluate(() => view.hasFocus), true)
    await key('ControlOrMeta+f')
    await page.keyboard.type('1234')
    assert.equal(await page.locator('input[name=search]').inputValue(), '1234')
    assert.equal(await level(), '2')
    await key('Escape')
    await click('Undo')
    assert.equal(await latest(), sample)
  })

  await t.test('repeated changes preserve reverse selections, anchor, hidden edits and undo', async () => {
    await open(sample.repeat(2), 'repeat.ts', 4)
    await page.evaluate(() => select([[view.state.doc.line(13).to, view.state.doc.line(11).from]]))
    const before = await selection()
    await click('Summary')
    for (const number of ['1', '3', '4', '2', '1', '4', '3', '2']) {
      await key(number)
      assert.equal(await level(), number)
      assert.deepEqual(await selection(), before)
      if (number === '1') {
        await page.locator('.glimpse-symbols [aria-current=true]').waitFor()
        assert.equal(await page.locator('.glimpse-symbols [aria-current=true] small').last().textContent(), '8–14')
      }
    }
    await key('Escape')
    await key('Backspace')
    assert.equal(await latest(), undefined)
    assert.deepEqual(await selection(), before)
    assert.equal(await page.evaluate(() => foldCount()), 1)
    await key('Backspace')
    assert.notEqual(await latest(), sample.repeat(2))
    await click('Source')
    await click('Undo')
    assert.equal(await latest(), sample.repeat(2))
    assert.deepEqual(await selection(), before)
  })
}
