import assert from 'node:assert/strict'
import { cursorStyleChecks } from './cursorStyleChecks.mjs'
import { readingWidthChecks } from './readingWidthChecks.mjs'

const relative = { lineNumbers: 'relative', activeLine: false, whitespace: 'all', wrap: true }

export async function displayChecks(t, page, { mount, click, sample, selection, key }) {
  const display = prefs => page.evaluate(value => window.setDisplay(value), prefs)
  const numbers = () => page.locator('.cm-lineNumbers .cm-gutterElement').evaluateAll(rows =>
    rows.filter(row => getComputedStyle(row).visibility === 'visible').map(row => Number(row.textContent)))
  const count = selector => page.locator(selector).count()
  const settle = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))))

  await cursorStyleChecks(t, page, { mount, sample, key, settle })
  await readingWidthChecks(t, page, { mount, sample, key, settle })

  await t.test('relative numbers follow the main head on cursor moves, selections and edits', async () => {
    await mount('a\nb\nc\nd\ne', 'lines.txt', 921, false, 4, false, false, relative)
    assert.deepEqual(await numbers(), [1, 1, 2, 3, 4])
    await page.evaluate(() => view.focus())
    await key('ArrowDown')
    await key('ArrowDown')
    assert.deepEqual(await numbers(), [2, 1, 3, 1, 2])
    await page.evaluate(() => select([[8, 2]]))
    assert.deepEqual(await numbers(), [1, 2, 1, 2, 3])
    await page.evaluate(() => view.dispatch({ changes: { from: 0, insert: 'x\n' } }))
    assert.deepEqual(await numbers(), [2, 1, 3, 1, 2, 3])
    await display(undefined)
    assert.deepEqual(await numbers(), [1, 2, 3, 4, 5, 6])
  })

  await t.test('live whitespace, wrapping and highlight changes keep edits, selection, folds and undo', async () => {
    const source = 'const\tname = 1  \r\n' + sample
    await mount(source, 'display.ts', 922, false, 2)
    assert.equal(await count('.cm-activeLine'), 1)
    assert.equal(await page.locator('.cm-lineNumbers .cm-activeLineGutter').innerText(), '1')
    assert.equal(await count('.cm-highlightTab, .cm-highlightSpace, .cm-trailingSpace, .cm-lineWrapping'), 0)
    assert.deepEqual(await numbers(), [1, 2, 9])
    await page.evaluate(() => {
      view.dispatch({ changes: { from: 6, insert: 'x' } })
      select([[10, 3], [view.state.doc.length, view.state.doc.length]])
    })
    const before = await selection()
    await display(relative)
    assert.deepEqual(await numbers(), [1, 1, 8])
    assert.equal(await count('.cm-activeLine, .cm-activeLineGutter'), 0)
    assert.equal(await count('.cm-lineWrapping'), 1)
    assert.equal(await count('.cm-highlightTab'), 1)
    assert.ok(await count('.cm-highlightSpace') > 2)
    const themed = await page.evaluate(() => {
      view.dom.style.setProperty('--accent', '#134679')
      view.dom.style.setProperty('--dim', '#24486c')
      return [
        getComputedStyle(view.dom.querySelector('.glimpse-current-number')).color,
        getComputedStyle(view.dom.querySelector('.cm-highlightSpace')).backgroundImage,
      ]
    })
    assert.equal(themed[0], 'rgb(19, 70, 121)')
    assert.ok(themed[1].includes('rgb(36, 72, 108)'))
    await display({ ...relative, lineNumbers: 'off', whitespace: 'trailing' })
    assert.equal(await count('.cm-highlightSpace, .cm-highlightTab, .cm-lineNumbers'), 0)
    assert.deepEqual(await page.locator('.cm-trailingSpace').allTextContents(), ['  '])
    assert.equal(await count('.cm-foldGutter'), 1)
    assert.equal(await page.evaluate(() => foldCount()), 1)
    assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '2')
    await click('Symbol outline')
    await display(undefined)
    assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '1')
    await click('Summary')
    assert.deepEqual(await selection(), before)
    assert.deepEqual(await page.evaluate(() => [view.dom.isConnected, ...changes]), [true, source.replace('name', 'xname')])
    await click('Undo')
    assert.equal(await page.evaluate(() => changes.at(-1)), source)
  })

  await t.test('display changes retain scroll offsets and wrapping keeps the source viewport anchored', async () => {
    const source = Array.from({ length: 300 }, (_, i) => i + '\t' + 'long text '.repeat(15)).join('\n')
    await mount(source, 'scroll.txt', 923)
    await page.evaluate(() => {
      const root = view.dom.closest('.glimpse-editor')
      root.style.width = '460px'
      root.style.height = '300px'
    })
    await settle()
    await page.evaluate(() => { view.scrollDOM.scrollTop = 2800; view.scrollDOM.scrollLeft = 110 })
    await settle()
    const viewport = () => page.evaluate(() => {
      const { scrollTop, scrollLeft, scrollWidth, clientWidth } = view.scrollDOM
      const block = view.lineBlockAtHeight(scrollTop)
      return { scrollTop, scrollLeft, from: block.from, offset: scrollTop - block.top, scrollWidth, clientWidth }
    })
    const before = await viewport()
    assert.ok(before.scrollTop > 0 && before.scrollLeft > 0)
    await display({ wrap: false, lineNumbers: 'absolute', activeLine: true, whitespace: 'off', tabWidths: { default: 8 } })
    await settle()
    const resized = await viewport()
    assert.equal(resized.scrollTop, before.scrollTop)
    assert.equal(resized.scrollLeft, before.scrollLeft)
    assert.ok(resized.scrollWidth > before.scrollWidth)
    await display({ ...relative, wrap: false })
    await settle()
    const after = await viewport()
    assert.equal(after.scrollTop, before.scrollTop)
    assert.equal(after.scrollLeft, before.scrollLeft)
    await display(relative)
    await settle()
    const wrapped = await viewport()
    assert.equal(wrapped.from, before.from)
    assert.ok(Math.abs(wrapped.offset - before.offset) < 2)
    assert.ok(wrapped.scrollWidth <= wrapped.clientWidth + 1)
    await display({ ...relative, tabWidths: { default: 2 } })
    await settle()
    assert.equal((await viewport()).from, wrapped.from)
    await display(undefined)
    await settle()
    const reset = await viewport()
    assert.equal(reset.from, before.from)
    assert.equal(reset.scrollLeft, before.scrollLeft)
    await display(relative)
    await settle()
    await page.evaluate(() => { view.scrollDOM.scrollTop = 200 })
    await settle()
    const moved = await viewport()
    await display(undefined)
    await settle()
    assert.equal((await viewport()).from, moved.from)
  })
}
