import assert from 'node:assert/strict'

export async function referenceReadingChecks(t, page, { mount, sample, selection, key }) {
  const ref = page.locator('.glimpse-reference')
  const content = ref.locator('.cm-content')
  const folds = content.locator('.glimpse-fold')
  const rows = content.locator('.cm-line')
  const render = props => page.evaluate(value => jump(undefined, false, undefined, undefined, undefined, value), props)
  const snapshot = {
    path: 'helpers.ts',
    text: [
      'function read(x) {', '  const hidden = 1', '  const b = 2', '  if (!x) return 0',
      '  const c = 3', '  const data = load(x)', '  const extra = 4', '  return data', '}',
      'function other() {', '  return another', '}',
    ].join('\r\n'),
  }
  const selected = () => content.evaluate(node => {
    const { state } = view.constructor.findFromDOM(node)
    const { from, to } = state.selection.main
    return state.sliceDoc(from, to)
  })

  await t.test('Reference levels and live Preview limits leave primary edits, focus, selection and folds alone', async () => {
    await mount(sample, 'primary.ts', 18200, false, 2)
    await page.evaluate(() => {
      view.focus()
      view.dispatch({ changes: { from: 0, insert: ' ' } })
      select([[8, 1]])
    })
    const before = await selection()
    const original = await page.evaluate(() => [sourceState(), foldCount()])
    await render(snapshot)
    const element = await content.elementHandle()
    assert.equal(await rows.count(), 12)
    await render({ ...snapshot, level: 2 })
    assert.equal(await folds.count(), 2)
    assert.doesNotMatch(await content.innerText(), /hidden|load|another/)
    for (const n of [3, 1, 5, 2]) {
      await render({ ...snapshot, level: 3, previewLines: n })
      assert.equal(await rows.count(), n + 5)
      assert.match(await content.innerText(), /if \(!x\) return 0/)
    }
    await render({ ...snapshot, level: 4 })
    assert.equal(await folds.count(), 0)
    assert.equal(await content.innerText(), snapshot.text.replaceAll('\r\n', '\n'))
    assert.equal(await element.evaluate(el => el.isConnected), true)
    assert.equal(await content.getAttribute('aria-readonly'), 'true')
    assert.equal(await page.evaluate(() => view.hasFocus), true)
    assert.deepEqual(await selection(), before)
    assert.deepEqual(await page.evaluate(() => [sourceState(), foldCount()]), original)
    await render(null)
  })

  await t.test('Reference target and Find stay revealed across density changes and unrelated updates', async () => {
    await mount(sample, 'primary.ts', 18201, false, 4)
    const target = { requestId: 1, line: 2, column: 9, query: 'hidden' }
    const show = options => render({ ...snapshot, target, ...options })
    await show({ level: 2 })
    assert.equal(await selected(), 'hidden')
    assert.equal(await folds.count(), 1)
    await show({ level: 3, previewLines: 1 })
    assert.match(await content.innerText(), /hidden/)
    await show({ level: 2 })
    await folds.click()
    await show({ level: 2, previewLines: 5, focusDimming: 'subtle', display: {
      wrap: true, lineNumbers: 'relative', whitespace: 'trailing', activeLine: false,
    } })
    assert.equal(await folds.count(), 0)
    assert.deepEqual(await page.evaluate(() => targetResults), [[1, null]])
    await content.focus()
    await key('ControlOrMeta+f')
    const find = ref.locator('[name=search]')
    await find.selectText()
    await find.pressSequentially('extra')
    await key('Enter')
    assert.equal(await selected(), 'extra')
    await show({ level: 3, previewLines: 1 })
    await show({ level: 3, previewLines: 2 })
    assert.equal(await find.inputValue(), 'extra')
    assert.equal(await selected(), 'extra')
    assert.match(await content.innerText(), /extra/)
    await key('Escape')
    await show({ level: 2, target: { ...target, requestId: 2, line: 11, column: 10, query: 'another' } })
    assert.equal(await selected(), 'another')
    assert.equal(await folds.count(), 1)
    assert.doesNotMatch(await content.innerText(), /extra/)
    await key('x')
    assert.equal(await selected(), 'another')
    assert.deepEqual(await page.evaluate(() => targetResults), [[1, null], [2, null]])
    await render(null)
  })

  await t.test('Reference refresh applies density to Python and Rust, keeps reversed selections and skips plain text', async () => {
    await mount(sample, 'primary.ts', 18202, false, 4)
    const text = 'def read(x):\n    a = 1\n    b = 2\n    return x'
    await render({ path: 'helper.py', text, level: 3, previewLines: 1 })
    assert.equal(await rows.count(), 2)
    await render({ path: 'helper.py', text, level: 4 })
    await content.evaluate(node => {
      const ref = view.constructor.findFromDOM(node)
      ref.dispatch({ selection: { anchor: ref.state.doc.length, head: 0 } })
    })
    await render({ path: 'helper.py', text, level: 2 })
    assert.equal(await folds.count(), 0)
    assert.equal(await selected(), text)
    assert.equal(await content.evaluate(node => view.constructor.findFromDOM(node).state.selection.main.head), 0)
    await render({ path: 'helper.py', text: text.replace('read', 'next'), level: 2 })
    assert.equal(await folds.count(), 1)
    const rust = 'fn read() {\n    let a = 1;\n    work();\n    return;\n}'
    await render({ path: 'lib.rs', text: rust, level: 3, previewLines: 1 })
    assert.equal(await rows.count(), 3)
    await render({ path: 'notes.txt', text: rust, level: 2 })
    assert.equal(await content.innerText(), rust)
    await render(null)
  })
}
