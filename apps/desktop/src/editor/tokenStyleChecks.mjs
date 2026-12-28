import assert from 'node:assert/strict'
import { declarationTokenChecks } from './declarationTokenChecks.mjs'

const labels = {
  keyword: 'function', function: 'read', variable: 'input', property: 'value', type: 'Box',
  operator: '+', number: '42', constant: 'true', string: '"ok"', comment: '// note',
}

export async function tokenStyleChecks(t, page, { mount, selection, latest, key }) {
  const setStyle = (name, weight = '', style = '') => page.evaluate(([name, weight, style]) => {
    const root = document.documentElement.style
    root.setProperty('--' + name + '-weight', weight)
    root.setProperty('--' + name + '-style', style)
  }, [name, weight, style])
  const styles = selector => page.locator(selector).evaluateAll(nodes =>
    Object.fromEntries(nodes.map(node => {
      const { fontWeight, fontStyle } = getComputedStyle(node)
      return [node.textContent, [fontWeight, fontStyle]]
    })))

  await declarationTokenChecks(t, page, { mount, selection })

  await t.test('original ten syntax categories update independently and reset without changing edits or selection', async () => {
    const source = 'class Box {}\nfunction read(input: Box) {\n  return input.value + 42 || true || "ok"\n}'
    await mount(source, 'styles.ts', 1801, false, 4)
    await page.evaluate(() => {
      view.focus()
      view.dispatch({ changes: { from: view.state.doc.length, insert: '\n// note' } })
      select([[9, 6]])
      window.beforeStyle = view.state.doc
    })
    const before = await selection()
    async function check(active) {
      const tokens = await styles('.cm-line span')
      for (const [name, label] of Object.entries(labels)) {
        const italic = (name === 'comment') !== (active === name)
        assert.deepEqual(tokens[label], [active === name ? '700' : '400', italic ? 'italic' : 'normal'], name)
      }
    }
    await check()
    for (const name of Object.keys(labels)) {
      await setStyle(name, 'bold', name === 'comment' ? 'normal' : 'italic')
      await check(name)
      await setStyle(name)
    }
    await check()
    assert.ok(await page.evaluate(() => beforeStyle === view.state.doc && view.dom.isConnected && view.hasFocus))
    assert.deepEqual(await selection(), before)
    assert.equal(await latest(), source + '\n// note')
    await key('ControlOrMeta+z')
    assert.equal(await latest(), source)
  })

  await t.test('wrapped Python source remeasures changed line height on preview and reset', async () => {
    const style = await page.addStyleTag({ content: `
      .glimpse-editor { width: 330px; height: 560px }
      .glimpse-editor .cm-content { font-family: Arial, sans-serif; font-size: 16px }
    ` })
    try {
      const display = { wrap: true, lineNumbers: 'off', activeLine: false, whitespace: 'off' }
      await mount('# ' + 'iiii '.repeat(100) + '\npass', 'wrap.py', 1802, false, 4, false, false, display)
      await setStyle('comment', 'normal', 'normal')
      const measure = () => page.waitForFunction(() => {
        const height = view.contentDOM.querySelector('.cm-line').getBoundingClientRect().height
        return height > view.defaultLineHeight && Math.abs(view.lineBlockAt(0).height - height) < 1 && height
      }).then(handle => handle.jsonValue())
      const initial = await measure()
      await setStyle('comment', 'bold', 'normal')
      assert.ok(await measure() > initial)
      await setStyle('comment', 'normal', 'normal')
      assert.equal(await measure(), initial)
      assert.equal(await latest(), undefined)
    } finally {
      await setStyle('comment')
      await style.evaluate(element => element.remove())
    }
  })

  await t.test('live styles reach reference and both sides of syntax-enabled disk and checkpoint comparisons', async () => {
    const disk = 'const oldValue = 1'
    const buffer = 'const newValue = 2'
    await mount(buffer, 'active.ts', 1803, false, 2)
    await page.evaluate(text => jump(undefined, false, undefined, undefined, undefined, { path: 'ref.ts', text }), disk)
    await setStyle('keyword', 'normal', 'italic')
    for (const pane of ['.glimpse-editor', '.glimpse-reference']) {
      assert.deepEqual((await styles(pane + ' .cm-line span')).const, ['400', 'italic'])
    }
    assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '2')
    for (const baseline of ['disk', 'checkpoint']) {
      await setStyle('keyword')
      await page.evaluate(props => compare(props), { path: 'diff.ts', baseline, disk, buffer })
      await page.evaluate(() => window.styledDiff = diff)
      await setStyle('keyword', 'bold', 'italic')
      for (const line of ['.cm-deletedLine', '.cm-changedLine']) {
        assert.deepEqual((await styles('.disk-diff ' + line + ' span')).const, ['700', 'italic'])
      }
      assert.ok(await page.evaluate(() => styledDiff === diff && diff.state.readOnly))
    }
    await setStyle('keyword')
    await page.evaluate(() => compare(null))
  })
}
