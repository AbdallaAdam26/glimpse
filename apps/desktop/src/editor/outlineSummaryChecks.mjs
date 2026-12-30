import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

export async function outlineSummaryChecks(t, page, { mount, key }) {
  const list = page.locator('.glimpse-symbols')
  const rows = list.locator('button')
  const summaries = list.locator('.glimpse-outline-summary')
  const wait = count => page.waitForFunction(n => document.querySelectorAll('.glimpse-outline-summary').length === n, count)

  await t.test('Outline summaries share Atlas evidence and keep narrow read-only buttons and source jumps intact', async () => {
    const text = await readFile(new URL('../../../../tests/fixtures/reader/session.ts', import.meta.url), 'utf8')
    await mount(text, 'session.ts', 74601, false, 1, true, false, undefined, undefined, true)
    await rows.last().waitFor()
    const read = list.getByRole('button', { name: 'function readCache 15–19', exact: true })
    assert.equal(await read.count(), 1)
    assert.equal(await summaries.count(), 0)
    await page.evaluate(() => {
      document.querySelector('.glimpse-editor').style.width = '260px'
      browseBlocks(true)
      fileRows(1)
    })
    await wait(3)
    const items = await page.evaluate(() => digests[0].items)
    assert.deepEqual(await summaries.allTextContents(), items.map(item => item.summary))
    assert.equal(await read.getAttribute('aria-description'), items[2].summary)
    assert.equal(await list.locator('[data-tradeoff]').count(), 0)
    assert.equal(await rows.count(), 3)
    assert.ok(await list.evaluate(el => el.scrollWidth <= el.clientWidth))
    assert.ok(await summaries.last().evaluate(el => el.scrollWidth > el.clientWidth &&
      getComputedStyle(el).textOverflow === 'ellipsis' && el.clientHeight === 18))
    assert.ok(await read.evaluate(row => {
      const name = row.querySelector('span').getBoundingClientRect()
      const summary = row.querySelector('.glimpse-outline-summary').getBoundingClientRect()
      const range = row.querySelector('small:last-of-type').getBoundingClientRect()
      return summary.left === name.left && summary.right >= range.right && summary.top >= name.bottom
    }))
    await read.focus()
    await page.evaluate(() => fileHints(true))
    const title = items[2].summary + ' Trade-off on line 18: Malformed input can make JSON.parse throw a SyntaxError.'
    assert.equal(await read.getAttribute('aria-description'), title)
    assert.equal(await summaries.last().getAttribute('title'), title)
    assert.equal(await list.locator('[data-tradeoff]').count(), 1)
    assert.equal(await summaries.last().evaluate(el => getComputedStyle(el, '::before').content), '"△"')
    assert.ok(await read.evaluate(el => el === document.activeElement))
    await key('ArrowDown')
    await page.waitForSelector('.glimpse-symbols button:focus[aria-current=true]')
    assert.ok(await rows.nth(1).evaluate(el => el === document.activeElement))
    await page.evaluate(() => fileRows())
    await wait(0)
    await page.evaluate(() => fileRows(2))
    await wait(3)
    assert.equal(await page.evaluate(() => digests.length), 1)
    await summaries.last().click()
    assert.deepEqual(await page.evaluate(() => [view.hasFocus, view.state.readOnly,
      view.state.doc.lineAt(view.state.selection.main.head).number, opened, changes]), [true, true, 15, [], []])
  })

  await t.test('Outline summaries skip shared lines and update against the current unsaved document', async () => {
    const source = 'function a() {return 1} function b() {return 2}\nfunction c() {}\nconst last = () => 3'
    await mount(source, 'test.js', 74602, false, 1)
    await page.evaluate(() => fileRows(1))
    await wait(1)
    assert.equal(await summaries.textContent(), 'Returns 3.')
    await page.evaluate(() => {
      const from = view.state.doc.line(3).from
      view.dispatch({ changes: { from, to: view.state.doc.length, insert: '\nconst next = () => 4' } })
    })
    await page.waitForFunction(() => document.querySelector('.glimpse-outline-summary')?.textContent === 'Returns 4.')
    assert.equal(await list.getByRole('button', { name: 'function next 4', exact: true }).getAttribute('aria-description'), 'Returns 4.')
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.length, insert: '(' } }))
    await wait(0)
    assert.equal(await page.evaluate(() => changes.length), 2)
  })

  await t.test('Outline summaries preserve focused row position through async arrival and removal', async () => {
    const source = Array.from({ length: 60 }, (_, i) => 'function f' + i + '() { return ' + i + ' }').join('\n')
    await mount(source, 'many.js', 74603, false, 1)
    await rows.last().waitFor()
    await list.evaluate(el => {
      el.style.height = '220px'
      const target = el.querySelectorAll('button')[35]
      target.focus()
      target.scrollIntoView({ block: 'center' })
    })
    const position = () => rows.nth(35).evaluate(el => [el === document.activeElement, el.getBoundingClientRect().top])
    const before = await position()
    await page.evaluate(() => fileRows(1))
    await wait(60)
    assert.deepEqual(await position(), before)
    await page.evaluate(() => {
      const line = view.state.doc.line(36)
      const from = line.to - 4
      view.dispatch({ changes: { from, to: from + 2, insert: '705' } })
    })
    await summaries.filter({ hasText: 'Returns 705.' }).waitFor()
    assert.deepEqual(await position(), before)
    await page.evaluate(() => fileRows())
    await wait(0)
    assert.deepEqual(await position(), before)
    await list.evaluate(el => {
      el.scrollTop = 0
      el.querySelectorAll('button')[5].focus({ preventScroll: true })
    })
    const top = () => rows.nth(5).evaluate(el => el.getBoundingClientRect().top)
    const initial = await top()
    await page.evaluate(() => fileRows(1))
    await wait(60)
    assert.equal(await top(), initial)
  })
}
