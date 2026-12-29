import assert from 'node:assert/strict'
import { summaryScrollChecks } from './summaryScrollChecks.mjs'
import { readFile } from 'node:fs/promises'

export async function fileSummaryChecks(t, page, { mount, click, key }) {
  let id = 74500
  const shortcut = ' Shift+Enter or Shift+click to reveal source.'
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

  await t.test('Shift+Enter reveals the current unsaved implementation, records Back and keeps adjacent folds', async () => {
    const source = await readFile(new URL('../../../../tests/fixtures/reader/session.ts', import.meta.url), 'utf8')
    await mount(source, 'session.ts', ++id, false, 2)
    await page.evaluate(() => {
      view.dispatch({ changes: { from: 0, insert: '\n' } })
      select([[15, 9]])
      fileRows(1)
    })
    await wait(3)
    const [origin, state, changes, folds] = await snapshot()
    assert.equal(folds.length, 3)
    assert.deepEqual(state, ['\n' + source, 1, 0])
    await rows.first().focus()
    await key('ArrowDown')
    assert.match(await rows.nth(1).getAttribute('aria-keyshortcuts'), /Shift\+Enter/)
    await key('Shift+Enter')
    const offset = source.indexOf('function validateSession') + 1
    const [selection, after, edits, remaining] = await snapshot()
    assert.deepEqual(selection.ranges, [{ anchor: offset, head: offset }])
    assert.deepEqual(remaining, [folds[0], folds[2]])
    assert.deepEqual(after, state)
    assert.deepEqual(edits, changes)
    assert.deepEqual(await page.evaluate(() => [opened, view.hasFocus, locations.at(-1).canBack]), [[], true, true])
    assert.equal(await page.locator('[data-level="2"]').getAttribute('aria-pressed'), 'true')
    await page.evaluate(() => jump(undefined, false, { action: 'back', requestId: 1 }))
    assert.deepEqual((await snapshot())[0], origin)
    await click('Undo')
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 1])
  })

  await t.test('Shift+click reveals read-only source without opening Context or changing level', async () => {
    const source = await readFile(new URL('../../../../tests/fixtures/reader/session.ts', import.meta.url), 'utf8')
    await mount(source, 'session.ts', ++id, false, 3, false, false, undefined, undefined, true)
    await page.evaluate(() => { fileRows(1); fileHints(true) })
    await wait(3)
    const before = await snapshot()
    assert.ok(before[3].length > 0)
    await rows.nth(1).click({ modifiers: ['Shift'] })
    const at = source.indexOf('function validateSession')
    assert.deepEqual((await snapshot())[0].ranges, [{ anchor: at, head: at }])
    assert.deepEqual(await page.evaluate(() => [opened, view.hasFocus, view.state.readOnly, foldCount()]), [[], true, true, 0])
    assert.equal(await page.locator('[data-level="3"]').getAttribute('aria-pressed'), 'true')
    await key('x')
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 0])
    await rows.last().click()
    assert.equal(await page.evaluate(() => opened.length), 1)
  })

  await t.test('Shift+click puts immediate typing at the Python or Rust method declaration', async () => {
    for (const [path, source, declaration] of [
      ['reader.py', 'class Reader:\n    def read(self, x):\n        return x', 'def read'],
      ['reader.rs', 'impl Reader {\n  fn read(&self) {\n    item.unwrap_or(0)\n  }\n}', 'fn read'],
    ]) {
      await mount(source, path, ++id, false, 4)
      await show()
      await wait(1)
      await rows.first().click({ modifiers: ['Shift'] })
      const at = source.indexOf(declaration)
      assert.deepEqual((await snapshot())[0].ranges, [{ anchor: at, head: at }])
      assert.deepEqual(await page.evaluate(() => opened), [])
      await key('x')
      assert.deepEqual(await page.evaluate(() => sourceState()), [source.slice(0, at) + 'x' + source.slice(at), 1, 0])
      await key('ControlOrMeta+z')
      assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 1])
    }
  })

  await t.test('Shift activation ignores composing events and detached summaries', async () => {
    await mount('function first() { return 1 }\nfunction last() { return 2 }', 'f.js', ++id, false, 4)
    await show()
    await wait(2)
    await rows.last().focus()
    const before = await snapshot()
    await rows.last().evaluate(button => {
      window.oldRow = button
      button.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', shiftKey: true, isComposing: true }))
    })
    assert.deepEqual(await snapshot(), before)
    assert.deepEqual(await page.evaluate(() => {
      view.dispatch({ changes: { from: 0, insert: '\n' } })
      const start = view.state.selection.main.head
      oldRow.dispatchEvent(new MouseEvent('click', { shiftKey: true }))
      return [view.state.selection.main.head === start, locations.at(-1).canBack, opened]
    }), [true, false, []])
  })

  await t.test('File summaries toggle verified Atlas hints in place and invalidate them on edits', async () => {
    const text = await readFile(new URL('../../../../tests/fixtures/reader/session.ts', import.meta.url), 'utf8')
    await mount(text, 'session.ts', ++id, false, 4)
    await page.evaluate(() => { fileRows(1); browseBlocks(true) })
    await wait(3)
    const before = await snapshot()
    const row = rows.last()
    const summary = await row.textContent()
    const offset = text.indexOf('function readCache')
    const hint = { line: 18, text: 'Malformed input can make JSON.parse throw a SyntaxError.' }
    const title = summary + ' Trade-off on line 18: ' + hint.text
    const marked = page.locator('.glimpse-file-summary[data-tradeoff]')
    assert.equal(await marked.count(), 0)
    await rows.first().focus()
    await key('ArrowDown')
    await key('ArrowDown')
    await page.evaluate(() => { window.focusedRow = document.activeElement; fileHints(true) })
    assert.equal(await marked.count(), 1)
    assert.equal(await row.getAttribute('title'), title + shortcut)
    assert.equal(await row.getAttribute('aria-label'), 'readCache, line 15. ' + title + ' Open Context')
    assert.equal(await row.evaluate(el => getComputedStyle(el, '::before').content), '"△"')
    assert.equal(await row.textContent(), summary)
    assert.ok(await row.evaluate(el => el === focusedRow && el === document.activeElement && el.tabIndex === 0))
    await key('Enter')
    await rows.first().click()
    await page.evaluate(() => fileHints(false))
    assert.equal(await marked.count(), 0)
    assert.equal(await row.getAttribute('title'), summary + shortcut)
    assert.equal(await row.getAttribute('aria-label'), 'readCache, line 15. ' + summary + ' Open Context')
    await row.click()
    assert.deepEqual(await page.evaluate(() => digests.length), 1)
    assert.deepEqual(await snapshot(), before)
    const calls = [[1, 15, offset, hint], [1, 1, text.indexOf('function requireAuth')], [1, 15, offset]]
    assert.deepEqual(await page.evaluate(() => opened), calls)
    assert.equal(await page.evaluate(() => {
      fileHints(true)
      const stale = document.querySelector('.glimpse-file-summary[data-tradeoff]')
      const from = view.state.doc.line(18).from + 9
      view.dispatch({ changes: { from, to: from + 10, insert: 'decode' } })
      stale.click()
      return document.querySelectorAll('.glimpse-file-summary').length
    }), 0)
    await wait(3)
    assert.equal(await marked.count(), 0)
    assert.deepEqual(await page.evaluate(() => opened), calls)
    await row.click()
    assert.deepEqual(await page.evaluate(() => opened.at(-1)), [1, 15, offset])
    await click('Undo')
    await wait(3)
    assert.equal(await row.getAttribute('title'), title + shortcut)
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

  await summaryScrollChecks(t, page, { mount, key })
}
