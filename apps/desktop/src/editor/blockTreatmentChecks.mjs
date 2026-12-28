import assert from 'node:assert/strict'

export async function blockTreatmentChecks(t, page, { mount, key, selection, click }) {
  let id = 20200
  const code = [
    'const top = 1', 'function outer() {', '  const inner = () => {', '    return top',
    '  }', '  return inner()', '}', 'function last() { return 2 }',
  ].join('\r\n')
  const source = page.locator('.glimpse-editor .cm-content')
  const lines = source.locator('.cm-line')
  const open = (text = code, path = 'test.ts', level = 4) => mount(text, path, ++id, false, level)
  const set = mode => page.evaluate(mode => setTreatment(mode), mode)
  const at = n => page.evaluate(n => {
    const pos = view.state.doc.line(n).from
    select([[pos, pos]])
  }, n)
  const geometry = () => lines.evaluateAll(items => items.map(el => {
    const { x, y, width, height } = el.getBoundingClientRect()
    return [x, y, width, height]
  }))
  const edges = locator => locator.evaluateAll(items => items.map(el => {
    const style = getComputedStyle(el, '::before')
    return [style.borderTopWidth, style.borderBottomWidth]
  }))

  await t.test('Block treatments paint nested functions, track the caret and switch without changing line geometry', async () => {
    await open()
    const original = await geometry()
    const starts = source.locator('.glimpse-minimal')
    assert.equal(await starts.count(), 3)
    assert.notEqual(await starts.first().evaluate(el => getComputedStyle(el).boxShadow), 'none')
    await at(4)
    const current = source.locator('.glimpse-block-current')
    assert.match(await current.innerText(), /inner =/)
    assert.equal(await current.evaluate(el => getComputedStyle(el, '::before').borderLeftWidth), '2px')
    await set('bordered')
    assert.deepEqual(await edges(lines), [
      ['0px', '0px'], ['1px', '0px'], ['1px', '0px'], ['0px', '0px'],
      ['0px', '1px'], ['0px', '0px'], ['0px', '1px'], ['1px', '1px'],
    ])
    assert.equal(await source.locator('.glimpse-block-nested').count(), 3)
    assert.deepEqual(await geometry(), original)
    await at(6)
    assert.match(await current.innerText(), /outer/)
    await set('guides')
    assert.deepEqual(await geometry(), original)
    assert.equal(await source.locator('.glimpse-guides').count(), 4)
    const guide = await lines.nth(3).evaluate(el => {
      const style = getComputedStyle(el, '::before')
      return [style.backgroundImage, style.getPropertyValue('--guide-step'), style.getPropertyValue('--guide-width')]
    })
    assert.match(guide[0], /repeating-linear-gradient/)
    assert.deepEqual(guide.slice(1), ['2ch', '4ch'])
    await set('document')
    assert.deepEqual(await geometry(), original)
    assert.equal(await source.locator('.glimpse-minimal, .glimpse-bordered, .glimpse-guides').count(), 0)
    assert.deepEqual(await page.evaluate(() => sourceState()), [code, 0, 0])
  })

  await t.test('Folded Python decorators and Rust attributes have complete borders on the visible rows', async () => {
    for (const [path, text] of [
      ['a.py', '@trace\ndef read():\n    x = 1\n    return x\nnext = 0'],
      ['a.rs', '#[inline]\nfn read() {\n    run();\n}\nconst X: u8 = 0;'],
    ]) {
      await open(text, path, 2)
      await set('bordered')
      assert.deepEqual(await edges(lines), [['1px', '0px'], ['0px', '1px'], ['0px', '0px']], path)
      assert.equal(await page.evaluate(() => foldCount()), 1)
      await source.locator('.glimpse-fold').click()
      assert.equal(await source.locator('.glimpse-bordered').count(), 4)
      assert.deepEqual((await edges(lines))[3], ['0px', '1px'])
    }
  })

  await t.test('Treatments preserve manual folds, Find, dimming, selection and dirty undo', async () => {
    await open()
    await page.evaluate(() => {
      setDimming('medium')
      view.focus()
      view.dispatch({ changes: { from: 12, to: 13, insert: '8' } })
    })
    await at(2)
    await key('Control+Alt+[')
    const folds = await page.evaluate(() => foldCount())
    assert.ok(folds > 0)
    await set('bordered')
    assert.deepEqual((await edges(lines))[1], ['1px', '1px'])
    assert.equal(await lines.first().evaluate(el => getComputedStyle(el).opacity), '0.82')
    assert.equal(await page.evaluate(() => foldCount()), folds)
    await key('ControlOrMeta+f')
    const input = page.locator('.cm-search [name=search]')
    await input.pressSequentially('inner')
    await key('Enter')
    const before = await selection()
    assert.equal(await page.evaluate(() => view.state.sliceDoc(view.state.selection.main.from, view.state.selection.main.to)), 'inner')
    for (const mode of ['document', 'guides', 'minimal', 'bordered']) {
      await set(mode)
      assert.deepEqual(await selection(), before)
      assert.equal(await input.inputValue(), 'inner')
      assert.ok(await input.evaluate(el => el === document.activeElement))
      assert.ok(await source.locator('.cm-searchMatch').count())
    }
    await key('Escape')
    assert.deepEqual(await page.evaluate(() => sourceState()), [code.replace('1', '8'), 1, 0])
    await click('Undo')
    assert.deepEqual(await page.evaluate(() => sourceState()), [code, 0, 1])
  })

  await t.test('Structural treatments discard stale boundaries on edits and bound dense inputs', async () => {
    await open()
    await set('bordered')
    const blocks = source.locator('.glimpse-bordered')
    assert.equal(await blocks.count(), 7)
    await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.length, insert: '(' } }))
    assert.equal(await blocks.count(), 0)
    await click('Undo')
    assert.equal(await blocks.count(), 7)
    await open(Array.from({ length: 513 }, (_, i) => 'function f' + i + '() {}').join('\n'))
    await set('bordered')
    assert.equal(await blocks.count(), 0)
    await open('function f() {\n' + ' '.repeat(80) + 'return 1\n}')
    await page.evaluate(() => {
      view.dom.closest('.glimpse-editor').style.width = '220px'
      setDisplay({ wrap: true, lineNumbers: 'absolute', whitespace: 'off', activeLine: true })
    })
    const width = () => page.evaluate(() => view.scrollDOM.scrollWidth)
    const before = await width()
    await set('guides')
    assert.equal(await source.locator('.glimpse-guides').count(), 1)
    assert.equal(await width(), before)
  })

  await t.test('Reference treatment and tab guides update independently and skip unsupported or oversized files', async () => {
    await open()
    const ref = page.locator('.glimpse-reference')
    const show = (mode, width) => page.evaluate(([blockTreatment, python]) => setTreatment('document', {
      path: 'lib.py', text: 'def read():\n\treturn 1', blockTreatment,
      display: { wrap: false, lineNumbers: 'absolute', activeLine: true, whitespace: 'off', tabWidths: { python } },
    }), [mode, width])
    await show('bordered', 2)
    const element = await ref.locator('.cm-content').elementHandle()
    assert.equal(await ref.locator('.glimpse-bordered').count(), 2)
    for (const n of [2, 8]) {
      await show('guides', n)
      assert.equal(await ref.locator('.glimpse-guides').evaluate(el => el.style.getPropertyValue('--guide-step')), n + 'ch')
    }
    assert.ok(await element.evaluate(el => el.isConnected))
    assert.equal(await source.locator('.glimpse-guides, .glimpse-bordered').count(), 0)
    for (const [text, path] of [[code, 'notes.txt'], [code + '\n' + ' '.repeat(128001), 'large.ts']]) {
      await open(text, path)
      for (const mode of ['minimal', 'bordered', 'guides']) {
        await set(mode)
        assert.equal(await source.locator('.glimpse-' + mode).count(), 0)
      }
    }
  })
}
