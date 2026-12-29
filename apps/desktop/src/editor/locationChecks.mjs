import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { viewportChecks } from './viewportChecks.mjs'

const fixture = new URL('../../../../tests/fixtures/reader/', import.meta.url)
const expected = JSON.parse(await readFile(new URL('expected.json', fixture), 'utf8'))
const session = await readFile(new URL(expected.file, fixture), 'utf8')

export async function locationChecks(t, page, { mount, key, click, selection, latest }) {
  let id = 0
  const jump = (line, requestId = ++id) => page.evaluate(value => window.jump(value), { line, requestId })
  const run = (action, requestId = ++id) => page.evaluate(value => window.jump(undefined, false, value), { action, requestId })
  const line = () => page.evaluate(() => view.state.doc.lineAt(view.state.selection.main.head).number)
  const focused = () => page.evaluate(() => view.hasFocus)
  const folds = () => page.evaluate(() => foldCount())
  const check = async (canBack, canForward) => {
    assert.deepEqual(await page.evaluate(() => locations.at(-1)), { canBack, canForward })
  }
  const settle = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))))

  await viewportChecks(t, page, { mount, click, key, selection, settle })

  await t.test('reader outline history restores exact selections across density changes', async () => {
    await mount(session, expected.file, 610, false, 4)
    const [first, second] = expected.calls
    await check(false, false)
    await page.evaluate(n => {
      const start = view.state.doc.line(n).from
      select([[start + 17, start + 5], [view.state.doc.line(4).from, view.state.doc.line(4).from]])
    }, first.line)
    const origin = await selection()
    await click('Symbol outline')
    await page.locator('.glimpse-symbols button').filter({ hasText: first.callee }).click()
    assert.equal(await line(), first.targetLine)
    await check(true, false)
    await click('Preview')
    await click('Summary')
    await run('back')
    assert.equal(await focused(), true)
    assert.deepEqual(await selection(), origin)
    assert.equal(await folds(), 2)
    await check(false, true)
    await run('forward')
    assert.equal(await line(), first.targetLine)
    await jump(second.targetLine)
    await jump(second.targetLine)
    await run('back')
    assert.equal(await line(), first.targetLine)
    await check(true, true)
    await run('back')
    assert.deepEqual(await selection(), origin)
    await check(false, true)
    assert.equal(await latest(), undefined)
    assert.equal(await page.evaluate(() => view.state.doc.toString()), session.replace(/\r\n/g, '\n'))
  })

  await t.test('block commands clear the forward branch only on a new jump', async () => {
    await mount(session, expected.file, 611, false, 4)
    await run('nextBlock')
    await run('nextBlock', id)
    assert.equal(await line(), 6)
    await run('nextBlock')
    assert.equal(await line(), 15)
    await run('back')
    await run('back', id)
    assert.equal(await line(), 6)
    await check(true, true)
    await jump(6)
    await jump(999)
    await check(true, true)
    await run('previousBlock')
    await check(true, false)
    await run('forward')
    assert.equal(await line(), 1)
    await run('back')
    assert.equal(await line(), 6)
    await run('forward')
    assert.equal(await line(), 1)
    await check(true, false)
  })

  await t.test('nested history reveals the destination while retaining sibling folds', async () => {
    await mount('function outer() {\n  function inner() {\n    return 1\n  }\n}\nfunction sibling() {\n  return 2\n}', 'nested-history.ts', 612, false, 4)
    await jump(3)
    await jump(2)
    await run('toggleFold')
    await jump(1)
    await run('foldAll')
    assert.equal(await folds(), 3)
    await run('back')
    assert.equal(await line(), 2)
    assert.equal(await folds(), 2)
    await click('Symbol outline')
    await run('back')
    assert.equal(await line(), 3)
    assert.equal(await folds(), 1)
    assert.equal(await focused(), true)
    await run('forward')
    assert.equal(await line(), 2)
    assert.equal(await folds(), 1)
  })

  await t.test('outline jumps open nested targets without expanding unrelated summaries', async () => {
    const text = 'function outer() {\n  function inner() { return 1 }\n}\nfunction sibling() { return 2 }'
    await mount(text, 'summary-jump.ts', 616, false, 2)
    assert.equal(await folds(), 2)
    await click('Symbol outline')
    await page.locator('.glimpse-symbols button').filter({ hasText: 'inner' }).click()
    assert.equal(await line(), 2)
    assert.equal(await folds(), 1)
    await run('back')
    assert.equal(await line(), 1)
    assert.equal(await folds(), 1)
    await run('forward')
    assert.equal(await line(), 2)
    assert.equal(await folds(), 1)
  })

  await t.test('locations restore horizontal and vertical scroll and the visible source row', async () => {
    const long = session.replace('return validateSession', ' '.repeat(160) + 'return validateSession')
    await mount(long.repeat(36), 'viewport.ts', 613, false, 4)
    const viewport = () => page.evaluate(() => ({
      top: view.scrollDOM.scrollTop, left: view.scrollDOM.scrollLeft,
      row: view.lineBlockAt(view.state.selection.main.head).top - view.scrollDOM.scrollTop,
    }))
    await page.evaluate(() => {
      const root = view.dom.closest('.glimpse-editor')
      root.style.height = '300px'
      root.style.width = '600px'
    })
    await jump(212)
    await settle()
    await page.evaluate(() => { view.scrollDOM.scrollTop += 28; view.scrollDOM.scrollLeft = 325 })
    await settle()
    const before = await viewport()
    assert.ok(before.top > 0 && before.left > 0 && before.row > 0)
    await jump(450)
    await settle()
    const after = await viewport()
    await run('back')
    await settle()
    assert.deepEqual(await viewport(), before)
    await run('forward')
    await settle()
    assert.deepEqual(await viewport(), after)
    await click('Summary')
    await settle()
    await run('back')
    await settle()
    assert.equal(await line(), 212)
    assert.ok(Math.abs((await viewport()).row - before.row) < 2)
  })

  await t.test('history is bounded and rerendered requests never create return points', async () => {
    await mount('line\n'.repeat(70), 'bounded.txt', 615)
    await page.evaluate(() => {
      for (let n = 2; n <= 70; n++) {
        jump({ line: n, requestId: n })
        jump({ line: n, requestId: n })
      }
    })
    assert.deepEqual(await page.evaluate(() => locations), [
      { canBack: false, canForward: false }, { canBack: true, canForward: false },
    ])
    await page.evaluate(() => {
      for (let n = 1; n <= 65; n++) jump(undefined, false, { action: 'back', requestId: n })
    })
    assert.equal(await line(), 6)
    await check(false, true)
    await run('forward')
    assert.equal(await line(), 7)
    await check(true, true)
  })

  await t.test('edits and undo invalidate jumps, with fresh history on each file open', async () => {
    await mount('first\nsecond\nthird', 'first.txt', 614)
    await jump(2)
    await jump(3)
    await run('back')
    await check(true, true)
    await page.keyboard.type('x')
    await page.waitForFunction(() => changes.length > 0)
    await check(false, false)
    await jump(1)
    await check(true, false)
    await run('undo')
    await check(false, false)
    assert.equal(await latest(), 'first\nsecond\nthird')
    await run('back')
    assert.equal(await line(), 2)
    await jump(3)
    await check(true, false)
    await mount('new\nbuffer', 'next.txt', 614)
    await check(false, false)
    await run('back')
    assert.equal(await line(), 1)
    assert.equal(await focused(), true)
  })
}
