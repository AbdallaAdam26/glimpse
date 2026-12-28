import assert from 'node:assert/strict'

const legacy = { type: '#113355', 'type-weight': 'bold', variable: '#224466', 'variable-style': 'italic', ink: '#336699' }
const custom = {
  class: '#440011', 'class-weight': 'normal', 'class-style': 'italic',
  parameter: '#550022', 'parameter-weight': 'bold', 'parameter-style': 'normal',
  punctuation: '#660033', 'punctuation-weight': 'bold', 'punctuation-style': 'italic',
}
const type = ['rgb(17, 51, 85)', '700', 'normal']
const variable = ['rgb(34, 68, 102)', '400', 'italic']
const namedClass = ['rgb(68, 0, 17)', '400', 'italic']
const parameter = ['rgb(85, 0, 34)', '700', 'normal']
const punctuation = ['rgb(102, 0, 51)', '700', 'italic']

export async function declarationTokenChecks(t, page, { mount, selection }) {
  let id = 23700
  const apply = values => page.evaluate(([keys, values]) => {
    for (const key of keys) document.documentElement.style.setProperty('--' + key, values[key] ?? '')
  }, [Object.keys({ ...legacy, ...custom }), values])
  const styles = async (token, pane = '.glimpse-editor') => page.locator(pane + ' .cm-line span:not(:has(span))')
    .evaluateAll((nodes, token) => nodes.filter(n => n.textContent === token).map(n => {
      const { color, fontWeight, fontStyle } = getComputedStyle(n)
      return [color, fontWeight, fontStyle]
    }), token)

  await t.test('Class, parameter and punctuation styles inherit live defaults and override both readers without refolding', async () => {
    const text = 'class Box {}\r\nfunction read(item: Box) {\r\n  return item.name\r\n}'
    await mount(text, 'file.ts', ++id, false, 2)
    await page.evaluate(text => {
      view.focus()
      view.dispatch({ changes: { from: view.state.doc.length, insert: '\n' } })
      select([[8, 6]])
      jump(undefined, false, undefined, undefined, undefined, { path: 'ref.ts', text, level: 2 })
    }, text)
    const before = await selection()
    const hosts = await page.locator('.cm-editor').elementHandles()
    try {
      for (const override of [false, true, false]) {
        await apply(override ? { ...legacy, ...custom } : legacy)
        for (const pane of ['.glimpse-editor', '.glimpse-reference']) {
          assert.deepEqual(await styles('Box', pane), [override ? namedClass : type, type])
          assert.deepEqual(await styles('item', pane), [override ? parameter : variable])
          assert.deepEqual(await styles('(', pane), [override ? punctuation : ['rgb(51, 102, 153)', '400', 'normal']])
          assert.equal(await page.locator(pane + ' .glimpse-fold').count(), 1)
        }
      }
      for (const host of hosts) assert.ok(await host.evaluate(el => el.isConnected))
      assert.deepEqual(await selection(), before)
      assert.deepEqual(await page.evaluate(() => sourceState()), [text + '\r\n', 1, 0])
      await page.keyboard.press('ControlOrMeta+z')
      assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 1])
    } finally {
      await apply({})
      await page.evaluate(() => jump())
    }
  })

  await t.test('Declaration colors separate Python defaults, JS class expressions and Rust bindings from ordinary uses', async () => {
    await apply({ ...legacy, ...custom })
    try {
      await mount('const C = class Inner extends Base { run(x = fallback, { y }) { return x } }\nconst id = a => a', 'a.js', ++id, false, 4)
      assert.deepEqual(await styles('Inner'), [namedClass])
      assert.deepEqual(await styles('Base'), [variable])
      assert.deepEqual(await styles('fallback'), [variable])
      for (const name of ['x', 'a']) assert.deepEqual(await styles(name), [parameter, variable])
      assert.deepEqual(await page.locator('.glimpse-parameter').allTextContents(), ['x', 'a'])
      await mount('class Page:\n    def show(self, 名: Kind = fallback, *args, **kwargs):\n        return 名.title', 'a.py', ++id, false, 4)
      assert.deepEqual(await styles('Page'), [namedClass])
      assert.deepEqual(await styles('名'), [parameter, variable])
      assert.deepEqual(await styles('fallback'), [variable])
      assert.deepEqual(await styles('Kind'), [variable])
      assert.deepEqual(await styles('.'), [punctuation])
      assert.deepEqual(await styles(':'), [punctuation, punctuation, punctuation])
      assert.deepEqual(await page.locator('.glimpse-parameter').allTextContents(), ['self', '名', 'args', 'kwargs'])
      await mount('struct Page {}\nfn read(mut item: Page, (x, y): (i32, i32)) { let f = |arg| arg; item.title; let z = *ptr; }', 'a.rs', ++id, false, 4)
      assert.deepEqual(await styles('Page'), [type, type])
      assert.deepEqual(await styles('item'), [parameter, variable])
      assert.deepEqual(await styles('arg'), [parameter, variable])
      assert.deepEqual(await styles('*'), [['rgb(217, 220, 226)', '400', 'normal']])
      assert.deepEqual(await styles(':'), [punctuation, punctuation])
      assert.deepEqual(await page.locator('.glimpse-parameter').allTextContents(), ['item', 'arg'])
    } finally {
      await apply({})
    }
  })

  await t.test('Live parameter weight remeasures a wrapped declaration without changing source', async () => {
    const style = await page.addStyleTag({ content: `
      .glimpse-editor { width: 320px; height: 560px }
      .glimpse-editor .cm-content { font-family: Arial, sans-serif; font-size: 16px }
    ` })
    const names = Array.from({ length: 40 }, (_, i) => 'iiiiiiii' + i)
    const text = 'function run(' + names.join(', ') + ') {}'
    const display = { wrap: true, lineNumbers: 'off', activeLine: false, whitespace: 'off' }
    const height = () => page.waitForFunction(() => {
      const actual = view.contentDOM.querySelector('.cm-line').getBoundingClientRect().height
      return actual > view.defaultLineHeight && Math.abs(view.lineBlockAt(0).height - actual) < 1 && actual
    }).then(result => result.jsonValue())
    try {
      await mount(text, 'params.ts', ++id, false, 4, false, false, display)
      const initial = await height()
      await apply({ 'parameter-weight': 'bold' })
      assert.ok(await height() > initial)
      await apply({})
      assert.equal(await height(), initial)
      assert.deepEqual(await page.evaluate(() => sourceState()), [text, 0, 0])
    } finally {
      await apply({})
      await style.evaluate(el => el.remove())
    }
  })

  await t.test('Parameter marks clear after incomplete edits and skip comments, strings and excessive lists', async () => {
    const marks = page.locator('.glimpse-parameter')
    await mount('function run(value) { return value }', 'a.ts', ++id, false, 4)
    assert.deepEqual(await marks.allTextContents(), ['value'])
    await page.evaluate(() => view.dispatch({ changes: { from: 18, to: view.state.doc.length } }))
    assert.equal(await marks.count(), 0)
    await page.getByRole('button', { name: 'Undo', exact: true }).click()
    assert.deepEqual(await marks.allTextContents(), ['value'])
    const text = 'function huge(' + ' '.repeat(4096) + 'arg) {}\n// function fake(input) {}\nconst msg = "def read(x):"'
    await mount(text, 'b.ts', ++id, false, 4)
    assert.equal(await marks.count(), 0)
  })
}
