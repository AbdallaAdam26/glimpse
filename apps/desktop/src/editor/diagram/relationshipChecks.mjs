import assert from 'node:assert/strict'

export async function relationshipChecks(t, page, { mount, key }) {
  const text = [
    'function read() {', '  single(); single()', '  repeat()', '  other()', '  repeat()', '}',
    'function repeat() {}',
  ].join('\r\n')
  const open = async (test, level) => {
    await mount(text, 'diagram.ts', 33900 + level, false, level, true)
    await page.evaluate(() => {
      window.reports = []
      window.actions = []
      showDiagram(contexts.at(-1), {
        onEvidenceLine(line) {
          reports.push(line)
          queueMicrotask(() => setEvidence(line))
        },
        jump(line) {
          actions.push(line)
          jump({ line, requestId: actions.length })
        },
        follow(...args) { actions.push(args) },
      })
    })
    test.after(() => page.evaluate(() => window.closeDiagram?.()))
  }
  const button = name => page.getByRole('button', { name, exact: true })
  const marked = () => page.locator('.cm-evidenceLine').evaluateAll(rows =>
    rows.map(row => view.state.doc.lineAt(view.posAtDOM(row)).number))
  const snapshot = () => page.evaluate(() => [
    sourceState(), foldOffsets(), view.state.selection.toJSON(), view.scrollDOM.scrollTop, actions,
  ])

  await t.test('Relationship focus previews exact lines, skipping multi-line nodes until a site is chosen', async test => {
    await open(test, 4)
    const before = await snapshot()
    await button('function read').focus()
    assert.deepEqual(await marked(), [1])
    await key('ArrowDown')
    assert.deepEqual(await marked(), [2])
    await key('ArrowDown')
    assert.deepEqual(await marked(), [])
    await key('Enter')
    await key('Tab')
    assert.deepEqual(await marked(), [3])
    await key('Tab')
    assert.deepEqual(await marked(), [7])
    await key('Tab')
    assert.deepEqual(await marked(), [5])
    assert.deepEqual(await snapshot(), before)
    await key('Escape')
    assert.deepEqual(await marked(), [])
    const repeat = button('call repeat, 2 occurrences')
    assert.equal(await repeat.evaluate(el => el === document.activeElement), true)
    assert.equal(await repeat.getAttribute('aria-expanded'), 'false')
    await key('Space')
    await button('Go to definition at line 7 from line 5').click()
    assert.deepEqual(await page.evaluate(() => actions), [[7, 5, text.replaceAll('\r', '').lastIndexOf('repeat')]])
    assert.deepEqual(await marked(), [])
  })

  await t.test('Relationship hover leaves folded source untouched until explicit activation', async test => {
    await open(test, 2)
    const before = await snapshot()
    assert.ok(before[1].length)
    await button('call other').hover()
    assert.equal(await page.evaluate(() => reports.at(-1)), 4)
    assert.deepEqual(await marked(), [])
    await button('call repeat, 2 occurrences').click()
    assert.equal(await page.evaluate(() => reports.at(-1)), undefined)
    const site = button('Show source at line 5')
    await site.hover()
    assert.equal(await page.evaluate(() => reports.at(-1)), 5)
    assert.deepEqual(await snapshot(), before)
    await site.click()
    assert.deepEqual(await page.evaluate(() => actions), [5])
    assert.equal(await page.evaluate(() => view.state.doc.lineAt(view.state.selection.main.head).number), 5)
    assert.deepEqual(await marked(), [])
    assert.equal(await page.evaluate(() => foldCount()), 0)
  })

  await t.test('Relationship previews clear on pointer leave, blur, block changes and unmount', async test => {
    await open(test, 3)
    const root = button('function read')
    await root.hover()
    assert.deepEqual(await marked(), [1])
    await page.locator('.relation-intro').hover()
    assert.deepEqual(await marked(), [])
    await root.focus()
    assert.deepEqual(await marked(), [1])
    await root.blur()
    assert.deepEqual(await marked(), [])
    await root.focus()
    await page.evaluate(() => renderDiagram({ ...contexts.at(-1), revision: 1 }))
    assert.deepEqual(await marked(), [])
    await root.hover()
    assert.deepEqual(await marked(), [1])
    await page.evaluate(() => { closeDiagram(); window.closeDiagram = undefined })
    assert.deepEqual(await marked(), [])
  })
}
