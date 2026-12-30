import { completionChecks } from './completionChecks.mjs'
import assert from 'node:assert/strict'
import { workspaceSymbolChecks } from './workspaceSymbolChecks.mjs'

export async function navigationChecks(t, page, { mount, click, latest, sample }) {
  await workspaceSymbolChecks(t, page, mount)
  await completionChecks(t, page)
  const outline = () => page.evaluate(() => outlines.at(-1))
  const open = (text, path) => mount(text, path, 1, true)
  const jump = (line, requestId) => page.evaluate(request => window.jump(request), { line, requestId })
  const position = () => page.evaluate(() => ({
    line: view.state.doc.lineAt(view.state.selection.main.head).number,
    focused: view.hasFocus,
    folds: foldCount(),
  }))

  await t.test('Context return jump reveals the entire first line before paint and allows subsequent scrolling', async () => {
    const source = 'export function start(value: string) { return check(value) }\n' + '\n'.repeat(14) + sample.repeat(6)
    await mount(source, 'return.ts', 'context-return', false, 3)
    await page.evaluate(() => {
      const root = view.dom.closest('.glimpse-editor')
      root.style.width = '320px'
      root.style.height = '260px'
    })
    await jump(16, 1)
    await page.waitForFunction(() => view.scrollDOM.scrollTop > 20)
    const visible = await page.evaluate(async () => {
      view.scrollDOM.scrollLeft = 6
      window.jump({ line: 1, offset: 2, requestId: 2 })
      const inView = () => {
        const row = view.contentDOM.querySelector('.cm-activeLine').getBoundingClientRect()
        const viewport = view.scrollDOM.getBoundingClientRect()
        return row.top >= viewport.top && row.bottom <= viewport.bottom
      }
      const immediate = inView()
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      return [immediate, inView(), view.scrollDOM.scrollLeft]
    })
    assert.deepEqual(visible, [true, true, 6])
    await page.keyboard.press('Shift+ArrowRight')
    assert.deepEqual(await page.evaluate(async () => {
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      view.scrollDOM.scrollTop = 40
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      const { anchor, head } = view.state.selection.main
      return [view.scrollDOM.scrollTop, anchor, head, view.hasFocus]
    }), [40, 2, 3, true])
  })

  await t.test('initial Preview finishes folding every eligible function beyond the initial parse budget', async () => {
    const source = Array.from({ length: 500 }, (_, i) =>
      'function read' + i + '() {\n  const a = 1\n  const b = 2\n  const c = 3\n  const hidden = 4\n  return hidden\n}\n').join('')
    await mount(source, 'preview.ts', 8124, false, 3)
    await page.waitForFunction(() => foldCount() === 500)
    assert.equal(await page.evaluate(() => sourceState()[0]), source)
    assert.equal(await latest(), undefined)
  })

  await t.test('TypeScript declarations, methods, duplicate names and source ranges', async () => {
    await open([
      '// function fake() {}', 'export interface Shape {', '  area(): number', '}',
      'type Id = string | number', 'enum Color { Red, Blue }', 'namespace App.UI {',
      '  export class Square implements Shape {', '    #size() { return 1 }',
      '    area() {', '      const text = "function fake() {}"', '      return this.#size()', '    }',
      '    draw = () => {}', '  }', '}', 'declare function draw(id: Id): void;',
    ].join('\r\n'), 'types.ts')
    assert.deepEqual(await outline(), [
      { name: 'Shape', kind: 'interface', line: 2, endLine: 4 },
      { name: 'area', kind: 'method', line: 3, endLine: 3 },
      { name: 'Id', kind: 'type', line: 5, endLine: 5 },
      { name: 'Color', kind: 'enum', line: 6, endLine: 6 },
      { name: 'App.UI', kind: 'namespace', line: 7, endLine: 16 },
      { name: 'Square', kind: 'class', line: 8, endLine: 15 },
      { name: '#size', kind: 'method', line: 9, endLine: 9 },
      { name: 'area', kind: 'method', line: 10, endLine: 13 },
      { name: 'draw', kind: 'method', line: 14, endLine: 14 },
      { name: 'draw', kind: 'function', line: 17, endLine: 17 },
    ])
  })

  await t.test('JS, JSX and TSX use named bindings and ignore text and anonymous callbacks', async () => {
    await open('const a = 1, b = () => 2, c = function inner() {\n function nested() {}\n};\n[1].map(x => x)', 'many.js')
    assert.deepEqual(await outline(), [
      { name: 'a', kind: 'constant', line: 1, endLine: 1 },
      { name: 'b', kind: 'function', line: 1, endLine: 1 },
      { name: 'c', kind: 'function', line: 1, endLine: 3 },
      { name: 'nested', kind: 'function', line: 2, endLine: 2 },
    ])
    await open('const { source: alias, nested: { item } } = data; let [first] = list', 'patterns.js')
    assert.deepEqual(await outline(), [
      { name: 'alias', kind: 'constant', line: 1, endLine: 1 },
      { name: 'item', kind: 'constant', line: 1, endLine: 1 },
      { name: 'first', kind: 'variable', line: 1, endLine: 1 },
    ])
    await open('export default function Card() {\n return <p>class Fake</p>\n}', 'card.jsx')
    assert.deepEqual(await outline(), [{ name: 'Card', kind: 'function', line: 1, endLine: 3 }])
    await open('export const App: FC<Props> = () => (\n <Card />\n)', 'app.tsx')
    assert.deepEqual(await outline(), [{ name: 'App', kind: 'function', line: 1, endLine: 3 }])
    await open('function fake() {}', 'plain.txt')
    assert.deepEqual(await outline(), [])
  })

  await t.test('renaming and inserting lines refreshes the outline, undo restores it', async () => {
    await open(sample, 'rename.ts')
    const initial = await outline()
    await page.evaluate(() => view.dispatch({ changes: [
      { from: 0, insert: '// 🌿\n' }, { from: 16, to: 20, insert: 'load' },
    ] }))
    assert.deepEqual(await outline(), [{ name: 'load', kind: 'function', line: 2, endLine: 8 }])
    await click('Undo')
    assert.deepEqual(await outline(), initial)
    assert.equal(await latest(), sample)
  })

  await t.test('jumps reveal only the requested fold, repeat by ID, and preserve edit safety', async () => {
    await open(sample.repeat(2), 'jump.ts')
    await jump(4, 1)
    assert.deepEqual(await position(), { line: 4, focused: true, folds: 1 })
    await page.evaluate(() => select([[0, 0]]))
    await jump(4, 1)
    assert.equal((await position()).line, 1)
    await jump(4, 2)
    assert.equal((await position()).line, 4)
    await jump(0, 3)
    await jump(99, 4)
    assert.equal((await position()).line, 4)
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.press('Backspace')
    assert.equal(await latest(), undefined)
    assert.equal((await position()).folds, 0)
    assert.equal(await page.evaluate(() => outlines.length), 1)
    await page.keyboard.press('Backspace')
    assert.deepEqual(await outline(), [])
    await click('Undo')
    assert.equal(await latest(), sample.repeat(2))
    assert.equal((await outline()).length, 2)
  })

  await t.test('a nested jump opens all enclosing folds and keeps sibling folds intact', async () => {
    await open('function outer() {\n  function inner() {\n    return 1\n  }\n}\n' + sample, 'nestedJump.ts')
    const fold = () => page.keyboard.press(process.platform === 'darwin' ? 'Meta+Alt+[' : 'Control+Shift+[')
    await jump(2, 1)
    await fold()
    await jump(1, 2)
    await fold()
    assert.equal((await position()).folds, 3)
    await jump(3, 3)
    assert.deepEqual(await position(), { line: 3, focused: true, folds: 1 })
    assert.equal(await latest(), undefined)
    await open('a\r\nb\r\n', 'lines.txt')
    await jump(3, 4)
    assert.deepEqual(await position(), { line: 3, focused: true, folds: 0 })
  })

  await t.test('outline reaches past the viewport and cancels stale parses on reopen', async () => {
    const long = 'void 0;\n'.repeat(16000) + 'function tail() {}'
    await open(long, 'long.js')
    await page.waitForFunction(() => outlines.at(-1)?.at(-1)?.name === 'tail')
    assert.deepEqual(await outline(), [{ name: 'tail', kind: 'function', line: 16001, endLine: 16001 }])
    await jump(16001, 1)
    await page.waitForFunction(() => view.visibleRanges.some(range => range.to === view.state.doc.length))
    await open(long, 'other.js')
    await page.evaluate(() => view.dispatch({ changes: {
      from: view.state.doc.length - 'tail() {}'.length, to: view.state.doc.length, insert: 'edited() {}',
    } }))
    await page.waitForFunction(() => outlines.at(-1)?.at(-1)?.name === 'edited')
    assert.deepEqual(await outline(), [{ name: 'edited', kind: 'function', line: 16001, endLine: 16001 }])
    await open(long, 'reopening.js')
    await open('function fresh() {}', 'new.js')
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.deepEqual(await outline(), [{ name: 'fresh', kind: 'function', line: 1, endLine: 1 }])
  })
}
