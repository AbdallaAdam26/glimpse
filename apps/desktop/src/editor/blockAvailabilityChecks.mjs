import assert from 'node:assert/strict'

export async function blockAvailabilityChecks(t, page, { mount, key }) {
  const open = (text, id) => mount(text, 'bounds.ts', id, true, 3, true, false, undefined, undefined,
    false, undefined, undefined, true)
  const current = () => page.evaluate(() => {
    const { line, column } = positions.at(-1)
    const { previous, next } = blockAvailability(outlines.at(-1), line, column)
    return [line, column, previous, next]
  })

  await t.test('Callback availability follows keyboard movement across same-line function, class and method', async () => {
    const text = 'function read() { firstCall() } class Service { read() { secondCall() } }'
    await open(text, 33700)
    assert.deepEqual(await page.evaluate(() => outlines.at(-1)), [
      { name: 'read', kind: 'function', line: 1, endLine: 1 },
      { name: 'Service', kind: 'class', line: 1, endLine: 1 },
      { name: 'read', kind: 'method', line: 1, endLine: 1 },
    ])
    await page.evaluate(() => view.focus())
    await key('F6')
    const first = [1, 1, false, true]
    const middle = [1, text.indexOf('class') + 1, true, true]
    const last = [1, text.lastIndexOf('read') + 1, true, false]
    assert.deepEqual(await current(), first)
    for (const [press, expected] of [['k', first], ['j', middle], ['j', last], ['j', last],
      ['k', middle], ['k', first]]) {
      await key(press)
      assert.deepEqual(await current(), expected)
    }
    await key('Escape')
  })

  await t.test('Availability tracks UTF-16 columns after unsaved same-line shifts and between declarations', async () => {
    const row = '  function first() {} function second() {}'
    const column = row.indexOf('function second') + 1
    await open(['', row, '', 'function last() {}', ''].join('\r\n'), 33701)
    const bounds = (at = column) => page.evaluate(column => {
      const items = outlines.at(-1)
      return [[1, 1], [2, 1], [2, column - 1], [2, column], [3, 1], [4, 1], [5, 1]].map(([line, col]) => {
        const { previous, next } = blockAvailability(items, line, col)
        return [previous, next]
      })
    }, at)
    const before = [[false, true], [false, true], [false, true], [true, true],
      [true, true], [true, false], [true, false]]
    assert.deepEqual(await bounds(), before)
    await page.evaluate(() => {
      view.focus()
      view.dispatch({ changes: { from: view.state.doc.line(2).from, insert: '/*🌿*/' } })
    })
    const after = [...before]
    after[3] = [false, true]
    assert.deepEqual(await bounds(), after)
    assert.deepEqual(await bounds(column + '/*🌿*/'.length), before)
    await key('ControlOrMeta+z')
    assert.deepEqual(await bounds(), before)
    assert.deepEqual(await page.evaluate(() => blockAvailability([], 1, 1)), { previous: false, next: false })
  })
}
