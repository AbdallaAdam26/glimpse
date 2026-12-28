import assert from 'node:assert/strict'
import { syntaxListChecks } from './syntaxListChecks.mjs'

export async function syntaxIssueChecks(t, page, { mount, selection }) {
  let id = 9900
  const run = (action = 'nextSyntaxIssue', requestId = ++id) =>
    page.evaluate(command => jump(undefined, false, command), { action, requestId })
  const previous = () => run('previousSyntaxIssue')
  const head = () => page.evaluate(() => view.state.selection.main.head)
  const status = page.locator('.glimpse-editor [role=status].glimpse-syntax-status')
  const check = async message => {
    assert.ok(await status.isVisible())
    assert.equal(await status.innerText(), message)
    assert.equal(await page.locator('.glimpse-editor .cm-announced[aria-live=polite]').textContent(), message)
    assert.ok(await page.evaluate(() => view.hasFocus))
  }

  await syntaxListChecks(t, page, { mount, run, previous })

  await t.test('parser issue requests cycle by exact UTF-16 position and restore the original selection', async () => {
    const text = 'const x = "🌿"; const y = ; let z = ;'
    await mount(text, 'cycle.ts', ++id, false, 4)
    await page.evaluate(() => select([[4, 1], [10, 10]]))
    const before = await selection()
    assert.equal(await status.count(), 0)
    await run()
    await check('Parser issue 1 of 2 · Line 1, column 27')
    assert.equal(await head(), 26)
    await run('nextSyntaxIssue', id)
    assert.equal(await head(), 26)
    await run('back')
    assert.deepEqual(await selection(), before)
    assert.equal(await status.count(), 0)
    await run('forward')
    assert.equal(await head(), 26)
    await run()
    await check('Parser issue 2 of 2 · Line 1, column 37')
    assert.equal(await head(), 36)
    await run()
    assert.equal(await head(), 26)
    await previous()
    assert.equal(await head(), 36)
    await previous()
    assert.equal(await head(), 26)
    assert.deepEqual(await page.evaluate(() => [sourceState(), changes]), [[text, 0, 0], []])
  })

  await t.test('read-only issue navigation leaves Outline and reveals only affected folds', async () => {
    const text = ['function a() {', '  const x = ;', '}', 'function b() {', '  const y = ;', '}',
      'function c() {', '  return 0', '}'].join('\r\n')
    await mount(text, 'fold.js', ++id, false, 2)
    await page.evaluate(() => lock(true))
    await run('outline')
    assert.equal(await page.evaluate(() => foldCount()), 3)
    await previous()
    await check('Parser issue 2 of 2 · Line 5, column 13')
    assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '4')
    assert.deepEqual(await page.evaluate(() => [foldCount(), view.state.readOnly]), [2, true])
    assert.equal(await head(), 58)
    assert.match(await page.locator('.cm-activeLine').innerText(), /const y/)
    await run()
    assert.deepEqual(await page.evaluate(() => [foldCount(), sourceState(), changes]), [1, [text, 0, 0], []])
    assert.equal(await head(), 27)
  })

  await t.test('zero-width EOF errors include the last empty line and collapse coincident parser recovery nodes', async () => {
    for (const [path, text, position] of [
      ['a.ts', 'let a = (\r\n', 'Line 2, column 1'],
      ['a.py', 'def f(', 'Line 1, column 7'],
      ['a.rs', 'fn f() {', 'Line 1, column 9'],
    ]) {
      await mount(text, path, ++id, false, 4)
      await run()
      await check('Parser issue 1 of 1 · ' + position)
      await previous()
      assert.deepEqual(await page.evaluate(() => [view.state.selection.main.head === view.state.doc.length,
        view.state.selection.main.empty, sourceState()]), [true, true, [text, 0, 0]])
      await run('back')
      assert.equal(await head(), 0)
    }
  })

  await t.test('a distant EOF issue scrolls into view with feedback visible in a narrow editor', async () => {
    const text = '\n'.repeat(250) + 'let a = ('
    await mount(text, 'distant.ts', ++id, false, 4)
    await page.evaluate(() => {
      const root = view.dom.closest('.glimpse-editor')
      root.style.width = '220px'
      root.style.height = '240px'
    })
    await run()
    await check('Parser issue 1 of 1 · Line 251, column 10')
    assert.equal(await head(), text.length)
    await page.waitForFunction(() => {
      const caret = view.coordsAtPos(view.state.doc.length)
      const box = view.scrollDOM.getBoundingClientRect()
      return caret && view.scrollDOM.scrollTop > 0 && caret.top >= box.top && caret.bottom <= box.bottom
    })
    assert.ok(await status.evaluate(el => el.scrollWidth <= el.clientWidth))
  })

  await t.test('parser feedback clears on edits and history, with no automatic rescan or undo entries', async () => {
    await mount('let a = 1;\n)', 'edit.js', ++id, false, 4)
    await run()
    assert.equal(await head(), 11)
    await check('Parser issue 1 of 1 · Line 2, column 1')
    await page.keyboard.press('Delete')
    assert.equal(await status.count(), 0)
    await run()
    await check('No parser issues found.')
    await run('undo')
    assert.equal(await status.count(), 0)
    assert.equal(await page.evaluate(() => sourceState()[0]), 'let a = 1;\n)')
    await previous()
    await check('Parser issue 1 of 1 · Line 2, column 1')
    await run('redo')
    assert.equal(await status.count(), 0)
    assert.deepEqual(await page.evaluate(() => sourceState()), ['let a = 1;\n', 1, 0])
  })

  await t.test('empty, unsupported and over-budget checks keep selection and distinguish incomplete results', async () => {
    for (const [path, text, message] of [
      ['empty.ts', '', 'No parser issues found.'],
      ['plain.txt', 'let x = ;', 'Parser issues unavailable for this file type.'],
      ['large.js', 'let x = ;\n' + ' '.repeat(256000), 'Parser check incomplete.'],
      ['many.ts', 'const x = ;\n'.repeat(520), 'Parser check incomplete.'],
    ]) {
      await mount(text, path, ++id, false, 4)
      if (text) await page.evaluate(() => select([[4, 1]]))
      const before = await selection()
      assert.equal(await status.count(), 0)
      await run()
      await check(message)
      assert.deepEqual(await selection(), before)
      assert.deepEqual(await page.evaluate(() => changes), [])
    }
  })
}
