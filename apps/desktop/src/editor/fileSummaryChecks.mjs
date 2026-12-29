import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

export async function fileSummaryChecks(t, page, { mount, click, key }) {
  let id = 74500
  const rows = page.locator('.glimpse-file-summary')
  const waitForDigest = () => page.waitForFunction(() => digests.length)
  const show = () => page.evaluate(() => fileRows(1))
  const wait = count => page.waitForFunction(n => document.querySelectorAll('.glimpse-file-summary').length === n, count)
  const snapshot = () => page.evaluate(() => [view.state.selection.toJSON(), sourceState(), changes, foldOffsets()])

  await t.test('File summaries share the Atlas digest, keep the caret and offer one keyboard stop', async () => {
    const text = await readFile(new URL('../../../../tests/fixtures/reader/session.ts', import.meta.url), 'utf8')
    await mount(text, 'session.ts', ++id, false, 2, true)
    await page.evaluate(() => {
      view.focus()
      select([[14, 8]])
      inline()
    })
    const before = await snapshot()
    assert.equal(await rows.count(), 0)
    await show()
    await wait(3)
    assert.deepEqual(await snapshot(), before)
    assert.equal(await page.locator('.glimpse-inline-summary').count(), 3)
    assert.ok(await page.evaluate(() => view.hasFocus))
    await page.evaluate(() => {
      window.firstRow = document.querySelector('.glimpse-file-summary')
      browseBlocks(true)
      fileRows(2)
    })
    const items = await page.evaluate(() => digests.at(-1).items)
    assert.deepEqual(await rows.allTextContents(), items.map(item => item.summary))
    assert.deepEqual(items.map(item => item.line), [1, 6, 15])
    assert.equal(await page.locator('.glimpse-file-summary[tabindex="0"]').count(), 1)
    await rows.first().click()
    await rows.first().focus()
    await key('ArrowDown')
    assert.ok(await rows.nth(1).evaluate(button => button === document.activeElement))
    await key('Enter')
    await key('ArrowDown')
    await key('Space')
    assert.deepEqual(await page.evaluate(() => opened), items.map(item => [2, item.line, item.offset]))
    assert.deepEqual(await snapshot(), before)
    await page.evaluate(() => {
      view.focus()
      const at = view.state.doc.line(6).from
      select([[at, at]])
      inline()
      browseBlocks(false)
    })
    assert.ok(await rows.first().evaluate(button => button === firstRow))
    assert.equal(await page.locator('.glimpse-inline-summary').count(), 3)
    await page.evaluate(() => fileRows())
    assert.equal(await rows.count(), 0)
    assert.equal(await page.locator('.glimpse-inline-summary').textContent(), items[1].summary)
  })

  await t.test('File summaries ignore hidden, ambiguous and unsummarized declarations without requiring Context', async () => {
    const text = [
      'function outer() {', '  function inner() { return 1 }', '  return inner()', '}',
      'function a() { return 2 } function b() { return 3 }', 'function empty() {}',
      'const last = () => 4', 'function prior() {','} function next() { return 5 }',
    ].join('\r\n')
    await mount(text, 'fold.js', ++id, false, 4, false, false, undefined, undefined, true)
    await show()
    await wait(2)
    assert.deepEqual(await rows.allTextContents(), ['Returns 1.', 'Returns 4.'])
    await click('Summary')
    assert.deepEqual(await rows.allTextContents(), ['Returns 4.'])
    await rows.first().click()
    assert.deepEqual(await page.evaluate(() => opened), [[1, 7, text.replaceAll('\r', '').indexOf('last')]])
    await click('Source')
    await wait(2)
    assert.deepEqual(await page.evaluate(() => [sourceState(), contexts, changes]), [[text, 0, 0], [], []])
  })

  await t.test('File summaries clear immediately on edits, cancel stale activation and keep copy and undo exact', async () => {
    const source = 'function read() { return 1 }'
    await mount(source, 'edit.js', ++id, false, 4)
    await show()
    await wait(1)
    const result = await page.evaluate(() => {
      const row = document.querySelector('.glimpse-file-summary')
      view.focus()
      select([[view.state.doc.length, 0]])
      const clipboardData = new DataTransfer()
      view.contentDOM.dispatchEvent(new ClipboardEvent('copy', { bubbles: true, cancelable: true, clipboardData }))
      for (const insert of ['2', '3']) {
        const from = view.state.doc.length - 3
        view.dispatch({ changes: { from, to: from + 1, insert } })
      }
      row.click()
      return [clipboardData.getData('text/plain'), document.querySelectorAll('.glimpse-file-summary').length, opened]
    })
    assert.deepEqual(result, [source, 0, []])
    await wait(1)
    assert.equal(await rows.textContent(), 'Returns 3.')
    await key('ControlOrMeta+z')
    await page.waitForFunction(() => document.querySelector('.glimpse-file-summary')?.textContent === 'Returns 1.')
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 1])
  })

  await t.test('File summaries skip ambiguous declarations at the digest cap and later rows', async () => {
    const lines = Array.from({ length: 102 }, (_, i) => 'function f' + i + '() { return ' + i + ' }')
    lines[99] += ' function overflow() { return 999 }'
    await mount(lines.join('\n'), 'many.ts', ++id, false, 4)
    await page.evaluate(() => { fileRows(1); browseBlocks(true) })
    await waitForDigest()
    assert.deepEqual(await page.evaluate(() => [digests[0].partial, digests[0].items.length]), [true, 100])
    await page.evaluate(() => { view.scrollDOM.scrollTop = view.scrollDOM.scrollHeight })
    await rows.filter({ hasText: 'Returns 98.' }).waitFor()
    assert.equal(await rows.filter({ hasText: /^Returns (99|100|101|999)\./ }).count(), 0)
    assert.equal(await page.locator('.glimpse-file-summary[tabindex="0"]').count(), 1)
  })

  await t.test('File summaries keyboard navigation crosses virtualized gaps without moving the caret', async () => {
    const source = 'function first() { return 1 }' + '\n'.repeat(400) + 'function last() { return 2 }'
    await mount(source, 'far.js', ++id, false, 4)
    await show()
    await wait(1)
    await page.evaluate(() => view.focus())
    const before = await snapshot()
    await key('Escape')
    await key('Tab')
    assert.ok(await rows.first().evaluate(button => button === document.activeElement))
    await key('ArrowDown')
    await page.waitForFunction(() => document.activeElement.textContent === 'Returns 2.')
    await key('Enter')
    assert.deepEqual(await page.evaluate(() => opened), [[1, 401, source.indexOf('function last')]])
    await key('ArrowUp')
    await page.waitForFunction(() => document.activeElement.textContent === 'Returns 1.')
    assert.deepEqual(await snapshot(), before)
  })

  await t.test('File summaries respect digest limits, incomplete input and rapid cancellation', async () => {
    for (const [path, source] of [['test.ts', 'function broken('], ['big.ts', 'function f(){return 2}' + ' '.repeat(128001)],
      ['plain.txt', 'function f(){return 1}']]) {
      await mount(source, path, ++id, false, 4)
      await page.evaluate(() => { fileRows(1); browseBlocks(true) })
      await waitForDigest()
      assert.equal(await page.evaluate(() => digests.at(-1)), null)
      assert.equal(await rows.count(), 0)
    }
    for (const [path, source] of [['reader.py', 'class Reader:\n    def read(self, x):\n        return x'],
      ['reader.rs', 'impl Reader {\n  fn read(&self) { item.unwrap_or(0) }\n}']]) {
      await mount(source, path, ++id, false, 4)
      await page.evaluate(() => { fileRows(1); fileRows(); browseBlocks(true) })
      await waitForDigest()
      assert.equal(await rows.count(), 0)
      await show()
      assert.equal(await rows.textContent(), await page.evaluate(() => digests[0].items[0].summary))
    }
  })
}
