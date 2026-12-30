import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'
import { focused, sample } from './sampleFixture.mjs'

async function inView(button) {
  await button.page().waitForFunction(el => {
    const rect = el.getBoundingClientRect()
    const hit = (x, y) => el.contains(document.elementFromPoint(x, y))
    return rect.bottom <= innerHeight - 4 && el === document.activeElement &&
      hit(rect.left + rect.width / 2, rect.top + 2) &&
      hit(rect.left + rect.width / 2, rect.bottom - 2)
  }, await button.elementHandle())
}

const destinations = [
  ['Call path', 'Call from validateSession to readCache at line 7'],
  ['Relationships', 'call readCache'],
  ['Callers', 'Declaration validateSession at line 6'],
]

test('stacking and restoring keeps keyboard destinations visible across diagram views', async t => {
  const { page, panel, editor, key, click, errors, requests } = await sample(t, 1120)
  const button = name => panel.getByRole('button', { name, exact: true })
  for (const [view, label] of destinations) {
    await page.setViewportSize({ width: 1120, height: 690 })
    const target = button(label)
    await key('F8')
    await click('Diagram')
    await button(view).press('Enter')
    await panel.locator('.block-diagram button').first().press('End')
    await inView(target)
    for (const height of [540, 430]) {
      await page.setViewportSize({ width: 320, height })
      await page.waitForFunction(short => {
        const frame = document.querySelector('#context')
        return frame.clientWidth === 320 && frame.hasAttribute('data-short') === short
      }, height === 430)
      await inView(target)
    }
    await button('Expand diagram').press('Space')
    await button('Restore diagram size').waitFor()
    await target.press('Escape')
    await button('Expand diagram').waitFor()
    await inView(target)
    assert.equal(await button(view).getAttribute('aria-pressed'), 'true')
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
    await key('Escape')
    assert.ok(await focused(editor))
  }
  assert.deepEqual(await requests(), [])
  assert.deepEqual(errors, [])
})

test('a visible Call path anchor keeps its saved scroll offset on Back and resize', async t => {
  const source = [
    'function start() { left(); right() }',
    'function left() { return leaf() }',
    'function right() { return leaf() }',
    'function leaf() { return 1 }',
  ].join('\n')
  const { page, key, click, errors } = await launch(t, source, 320, { defaultLevel: 4, fontSize: 14 })
  await key('F8')
  await click('Diagram')
  await click('Call path')
  const graph = page.getByRole('region', { name: 'Call path for start' })
  const node = graph.getByRole('button', { name: 'Go to definition of left at line 2' })
  await node.focus()
  const saved = await node.evaluate(el => {
    const panel = el.closest('.call-path')
    panel.scrollTop += el.getBoundingClientRect().top - panel.getBoundingClientRect().top - 5
    return panel.scrollTop
  })
  assert.ok(saved > 0)
  await key('Enter')
  await page.getByRole('button', { name: 'Back', exact: true }).press('Enter')
  await inView(node)
  const scroll = () => graph.evaluate(el => el.scrollTop)
  assert.equal(await scroll(), saved)
  const before = await graph.boundingBox()
  await page.setViewportSize({ width: 320, height: 580 })
  await page.waitForFunction(height => document.querySelector('.call-path').clientHeight > height, before.height)
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await inView(node)
  assert.equal(await scroll(), saved)
  assert.deepEqual(errors, [])
})

async function sourcePosition(editor) {
  return editor.evaluate(async node => {
    const url = performance.getEntriesByType('resource').find(entry => entry.name.includes('@codemirror_view.js')).name
    const { EditorView } = await import(url)
    const view = EditorView.findFromDOM(node)
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    return { selection: view.state.selection.toJSON(), top: view.scrollDOM.scrollTop, left: view.scrollDOM.scrollLeft }
  })
}

for (const width of [320, 1120]) test('pointer diagram switch keeps Escape and restores the sample selection at ' + width, async t => {
  const { page, panel, key, click, editor, requests, errors } = await sample(t, width)
  await page.setViewportSize({ width, height: 440 })
  await key('F6')
  await key('4')
  await editor.getByText('validateSession', { exact: true }).last().dblclick()
  await editor.evaluate(node => node.parentElement.scrollTo(24, 48))
  const before = await sourcePosition(editor)
  assert.ok(before.top > 0)
  if (width === 320) assert.ok(before.left > 0)
  assert.notEqual(before.selection.ranges[0].anchor, before.selection.ranges[0].head)
  for (const destination of ['Evidence', 'Diagram', 'Flow']) {
    await key('F8')
    await click('Diagram')
    if (destination === 'Diagram') await click('Evidence')
    if (destination === 'Flow') await click('Flow')
    const toggle = panel.getByRole('button', { name: destination, exact: true })
    await toggle.waitFor()
    const retained = await focused(toggle)
    await key('Escape')
    const after = await sourcePosition(editor)
    assert.ok(retained)
    assert.ok(await panel.isHidden())
    assert.ok(await focused(editor))
    assert.deepEqual(after, before)
  }
  assert.deepEqual(await requests(), [])
  assert.deepEqual(errors, [])
})

test('compact Relationships shows the first call and connector before scrolling', async t => {
  const text = ['// 🌙 synthetic example', 'function first() {', '  return 42', '}',
    'function second() { return first() }', ...Array(120).fill('// extra line')].join('\r\n')
  const { page, editor, key, click, errors } = await launch(t, text, 320, { defaultLevel: 4, fontSize: 14 })
  await editor.getByText('second', { exact: true }).click()
  await key('F8')
  await click('Diagram')
  const panel = page.locator('#context')
  const graph = panel.getByRole('region', { name: 'Direct relationships for second' })
  const root = graph.getByRole('button', { name: 'function second' })
  const child = graph.getByRole('button', { name: 'call first' })
  await graph.locator('.relation-edges path').waitFor()
  assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth &&
    [...el.querySelectorAll('.context-views, .block-diagram')].every(node => node.scrollTop === 0)))
  for (const item of [root, child]) {
    assert.ok(await item.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return rect.height >= 32 && rect.bottom <= innerHeight - 4 &&
        [rect.top + 1, rect.bottom - 1].every(y => el.contains(document.elementFromPoint(rect.left + rect.width / 2, y)))
    }), await item.getAttribute('aria-label'))
  }
  await root.press('ArrowDown')
  await inView(child)
  assert.ok(await child.evaluate(el => parseFloat(getComputedStyle(el).outlineWidth) >= 2))
  await key('Enter')
  await graph.getByRole('button', { name: 'Show source at line 5' }).waitFor()
  await key('Escape')
  assert.ok(await focused(child))
  await key('Escape')
  assert.ok(await focused(editor))
  assert.deepEqual(errors, [])
})

test('pointer selection keeps Escape on the caller and declaration through diagram restore', async t => {
  const { panel, key, click, editor } = await sample(t, 720)
  await key('F8')
  await click('Diagram')
  await click('Callers')
  for (const name of [/^Caller .* at line /, /^Declaration .* at line /]) {
    await click('Expand diagram')
    const node = panel.getByRole('button', { name }).first()
    await node.click()
    assert.ok(await focused(node))
    assert.equal(await node.getAttribute('aria-expanded'), 'true')
    await key('Escape')
    await panel.getByRole('button', { name: 'Expand diagram' }).waitFor()
    assert.ok(await focused(node))
    await key('Escape')
    assert.equal(await node.getAttribute('aria-expanded'), 'false')
    assert.ok(await focused(node))
  }
  await key('Escape')
  assert.ok(await focused(editor))
})

test('compact caller selection keeps the source action visible below the node', async t => {
  const { page, panel, key, click } = await sample(t, 320)
  await page.setViewportSize({ width: 320, height: 540 })
  await key('F8')
  await click('Diagram')
  await click('Callers')
  const caller = panel.getByRole('button', { name: /^Caller .* at line / }).first()
  await caller.click()
  const show = panel.getByRole('button', { name: /^Show source at line / })
  assert.ok(await show.evaluate(el => {
    const rect = el.getBoundingClientRect()
    return [rect.top + 2, rect.bottom - 2].every(y => el.contains(document.elementFromPoint(rect.left + 10, y)))
  }))
  await key('Tab')
  assert.ok(await focused(show))
})
