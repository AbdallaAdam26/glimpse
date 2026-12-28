import assert from 'node:assert/strict'

export async function referenceTargetChecks(t, page, { mount, sample, selection, key, latest }) {
  const locate = (text, imported, path = 'lib/module.ts') =>
    page.evaluate(args => findExportTarget(...args), [text, path, imported])
  const pane = page.locator('.glimpse-reference')
  const content = pane.locator('.cm-content')
  const primary = page.locator('.glimpse-editor .cm-content')
  const render = (text, target) => page.evaluate(props =>
    jump(undefined, false, undefined, undefined, undefined, props), text === null ? null : { path: 'ref.ts', text, target })
  const selected = () => content.evaluate(node => {
    const { state } = view.constructor.findFromDOM(node)
    const { from, to } = state.selection.main
    const row = state.doc.lineAt(from)
    return { line: row.number, column: from - row.from + 1, query: state.sliceDoc(from, to) }
  })
  const results = () => page.evaluate(() => targetResults)

  await t.test('fresh export targets select declaration tokens with exact mixed-EOL UTF-16 coordinates', async () => {
    const prefix = '/* 🌿 name */ export const\t'
    const source = 'const alias = "name";\r\n' + prefix + 'name = 1;\rexport default function\n  View() { return <p/> }'
    assert.deepEqual(await locate(source, 'name', './ui.tsx'), { line: 2, column: prefix.length + 1, query: 'name' })
    assert.deepEqual(await locate(source, 'default', 'ui.tsx'), { line: 4, column: 3, query: 'View' })
    assert.deepEqual(await locate('export class Box {}', 'Box'), { line: 1, column: 14, query: 'Box' })
    assert.deepEqual(await locate('export default class Box {}', 'default'), { line: 1, column: 22, query: 'Box' })
    assert.deepEqual(await locate('export enum State { Ready }', 'State'), { line: 1, column: 13, query: 'State' })
    for (const expr of ['function () {}', 'x => x', '42']) {
      assert.deepEqual(await locate('export /* default */\n default ' + expr, 'default'),
        { line: 2, column: 2, query: 'default' })
    }
    assert.deepEqual(await locate('\nexport function run() {}', 'run'), { line: 2, column: 17, query: 'run' })
    assert.deepEqual(await locate('export function run() {}', 'run'), { line: 1, column: 17, query: 'run' })
    assert.equal(await locate('export function gone() {}', 'run'), null)
  })

  await t.test('export targets reject aliases, reexports, malformed syntax and ambiguous or oversized definitions', async () => {
    for (const source of ['export { run } from "./other"', 'export const run = 1; export { x as run }',
      'export function run() {} const run = 2', 'export function run() {', 'export type run = string',
      'export default function run() {}', 'export const run = 1;' + ' '.repeat(256000)]) {
      assert.equal(await locate(source, 'run'), null)
    }
    for (const source of ['const a = 1; export default a', 'export {a as default}', 'export default 1; export default 2',
      'export default function f(){}; const f = 1', 'export default function ' + 'a'.repeat(129) + '(){}']) {
      assert.equal(await locate(source, 'default'), null)
    }
    assert.equal(await locate('export const run = 1', 'run', '../lib.ts'), null)
  })

  await t.test('a distant reference target scrolls into view with a visible selection and leaves primary focus and edits alone', async () => {
    await mount(sample, 'active.ts', 1521, false, 4)
    await primary.focus()
    await key('x')
    const before = await selection()
    const style = await page.addStyleTag({ content: '.glimpse-reference {height: 200px; width: 350px}' })
    try {
      const text = 'void 0;\r\n'.repeat(400) + '\t/*🌙*/run()\rvoid 0'
      const target = { line: 401, column: 8, query: 'run' }
      await render(text, { ...target, requestId: 11 })
      await pane.locator('.cm-selectionBackground').first().waitFor()
      assert.deepEqual(await selected(), target)
      assert.ok(await pane.evaluate(node => {
        const rect = node.querySelector('.cm-selectionBackground').getBoundingClientRect()
        const bounds = node.getBoundingClientRect()
        return rect.width > 0 && rect.top >= bounds.top && rect.bottom <= bounds.bottom
      }))
      assert.deepEqual(await results(), [[11, null]])
      assert.ok(await page.evaluate(() => view.hasFocus))
      assert.deepEqual(await selection(), before)
      assert.equal(await latest(), 'x' + sample)
      await key('ControlOrMeta+z')
      assert.equal(await latest(), sample)
      assert.deepEqual(await selected(), target)
    } finally {
      await render(null)
      await style.evaluate(node => node.remove())
    }
  })

  await t.test('repeated reference requests reveal nested folds, skip duplicate IDs and reject stale targets without changes', async () => {
    await mount(sample, 'active.ts', 1522, false, 2)
    const text = 'function a() {\n  function b() {\n    return value\n  }\n}\nfunction c() {\n  return other\n}'
    const target = { line: 3, column: 12, query: 'value' }
    await render(text)
    const fold = () => key(process.platform === 'darwin' ? 'Meta+Alt+[' : 'Control+Shift+[')
    await content.focus()
    await key('ArrowDown')
    await fold()
    await key('ControlOrMeta+Home')
    await key('Control+Alt+[')
    await primary.focus()
    assert.equal(await pane.locator('.glimpse-fold').count(), 2)
    await render(text, { ...target, requestId: 1 })
    assert.deepEqual(await selected(), target)
    assert.equal(await pane.locator('.glimpse-fold').count(), 1)
    await content.focus()
    await key('ControlOrMeta+Home')
    await fold()
    await primary.focus()
    await render(text, { ...target, requestId: 1 })
    assert.equal(await pane.locator('.glimpse-fold').count(), 2)
    assert.deepEqual(await results(), [[1, null]])
    await render(text, { ...target, requestId: 2 })
    assert.deepEqual(await selected(), target)
    assert.deepEqual(await results(), [[1, null], [2, null]])
    const invalid = [{ line: 0 }, { line: 99 }, { column: 1.5 }, { column: 13 }, { query: 'Value' },
      { query: 'value\n' }, { query: '' }, { query: '🌿'.repeat(33) }]
    for (const [i, patch] of invalid.entries()) await render(text, { ...target, ...patch, requestId: i + 3 })
    const errors = (await results()).slice(2)
    assert.equal(errors.length, invalid.length)
    assert.ok(errors.every(([id, message], i) => id === i + 3 && message))
    assert.deepEqual(await selected(), target)
    assert.equal(await pane.locator('.glimpse-fold').count(), 1)
    assert.equal(await page.evaluate(() => foldCount()), 1)
    assert.ok(await page.evaluate(() => view.hasFocus))
    assert.equal(await latest(), undefined)
    await render(text.replace('value', 'changed'), { ...target, requestId: 10 })
    assert.match((await results()).at(-1)[1], /no longer matches/)
    assert.equal((await selected()).query, '')
    await render(null)
  })

  await t.test('closing a reference after a target refresh preserves immediate typing at the primary caret', async () => {
    const source = 'const first = 1\n export const second = 2'
    await mount(source, 'active.ts', 1523, false, 4)
    await primary.focus()
    await key('ArrowDown')
    await key('ArrowRight')
    const caret = source.indexOf('export')
    assert.deepEqual(await page.evaluate(() => [view.hasFocus, view.state.selection.main.head]), [true, caret])
    const target = { requestId: 1, line: 1, column: 14, query: 'helper' }
    await render('export const helper = 2', target)
    await content.focus()
    await page.waitForFunction(() => getSelection().toString() === 'helper')
    await render('export const changed = 2', { ...target, requestId: 2 })
    assert.match((await results()).at(-1)[1], /no longer matches/)
    await render(null)
    assert.deepEqual(await page.evaluate(() => [view.hasFocus, view.state.selection.main.head]), [false, caret])
    await primary.focus()
    await page.keyboard.insertText('x')
    assert.equal(await latest(), source.replace('export', 'xexport'))
    await key('ControlOrMeta+z')
    assert.equal(await latest(), source)
  })

  await t.test('native focus restores a reversed source selection before browser selectionchange', async () => {
    const source = 'const first = 1\nexport const second = 2'
    await mount(source, 'active.ts', 1524, false, 4)
    const head = source.indexOf('second')
    const anchor = head + 'second'.length
    await page.evaluate(pair => { view.focus(); select([pair]) }, [anchor, head])
    await render('export const helper = 2', { requestId: 1, line: 1, column: 14, query: 'helper' })
    await content.focus()
    await page.waitForFunction(() => getSelection().toString() === 'helper')
    await render(null)
    const restored = await page.evaluate(async () => {
      const { anchor, head } = view.state.selection.main
      view.contentDOM.focus()
      await Promise.resolve()
      const sel = getSelection()
      return [anchor, head, view.hasFocus, view.posAtDOM(sel.anchorNode, sel.anchorOffset),
        view.posAtDOM(sel.focusNode, sel.focusOffset)]
    })
    assert.deepEqual(restored, [anchor, head, true, anchor, head])
    await page.keyboard.insertText('x')
    assert.equal(await latest(), source.replace('second', 'x'))
    await key('ControlOrMeta+z')
    assert.equal(await latest(), source)
  })

  await t.test('clicking back into source places the caret at the pointer', async () => {
    const source = 'const first = 1\nexport const second = 2'
    await mount(source, 'active.ts', 1525, false, 4)
    await primary.focus()
    await key('ArrowDown')
    await render('const other = 3')
    await content.evaluate(node => node.focus({ preventScroll: true }))
    const offset = source.indexOf('first')
    const { x, y, inside } = await page.evaluate(pos => {
      const { left, top, bottom } = view.coordsAtPos(pos)
      const x = left + 1, y = (top + bottom) / 2
      return { x, y, inside: view.contentDOM.contains(document.elementFromPoint(x, y)) }
    }, offset)
    assert.ok(inside)
    await page.mouse.click(x, y)
    await page.keyboard.insertText('x')
    assert.equal(await latest(), source.replace('first', 'xfirst'))
    await render(null)
  })
}
