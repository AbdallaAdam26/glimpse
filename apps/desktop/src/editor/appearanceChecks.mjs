import assert from 'node:assert/strict'

const light = {
  bg: '#faf9f6', panel: '#efede9', ink: '#25272a', dim: '#50555b', accent: '#18539a',
  line: '#b9babb', selection: '#c9e0fa', keyword: '#64237c', function: '#004d99',
  variable: '#233144', property: '#883408', type: '#005d58', string: '#82420e',
  number: '#8b2637', comment: '#515961', operator: '#662968', constant: '#6d3617',
  'diagram-bg': '#f9f7f5', 'node-bg': '#f4dddd', 'node-label': '#78131a',
  connector: '#61636a', 'active-path': '#004ea0',
}

function rgb(hex) {
  return 'rgb(' + hex.slice(1).match(/../g).map(pair => parseInt(pair, 16)).join(', ') + ')'
}

export async function appearanceChecks(t, page, { mount, click, sample, selection, latest }) {
  const theme = mode => page.evaluate(({ mode, colors }) => {
    const root = document.documentElement
    root.dataset.theme = mode
    root.style.colorScheme = mode
    for (const [name, color] of Object.entries(colors)) {
      root.style.setProperty('--' + name, mode === 'light' ? color : '')
    }
  }, { mode, colors: light })
  const style = (selector, property = 'color', pseudo = null) =>
    page.locator(selector).first().evaluate((el, [prop, pseudo]) => getComputedStyle(el, pseudo)[prop], [property, pseudo])

  await t.test('live syntax, selection and focus colors preserve the buffer and undo', async () => {
    const source = 'class Box {}\nfunction read(input: Box) {\n  return input.value + 42 || true || "ok"\n}'
    await mount(source, 'palette.ts', 200, false, 4)
    await page.evaluate(() => {
      view.dispatch({ changes: { from: view.state.doc.length, insert: '\n// note' } })
      view.focus()
      select([[9, 6]])
      window.original = view.state
    })
    const before = await selection()
    const colors = () => page.locator('.cm-line span').evaluateAll(nodes =>
      Object.fromEntries(nodes.map(el => [el.textContent, getComputedStyle(el).color])))
    assert.equal((await colors()).function, rgb('#c5a5eb'))
    await theme('light')
    const tokens = await colors()
    for (const [label, name] of Object.entries({
      function: 'keyword', read: 'function', input: 'variable', value: 'property', Box: 'type',
      '+': 'operator', 42: 'number', true: 'constant', '"ok"': 'string', '// note': 'comment',
    })) assert.equal(tokens[label], rgb(light[name]), label)
    assert.equal(await style('.cm-content', 'backgroundColor', '::selection'), rgb(light.selection))
    assert.equal(await style('.cm-focused', 'outlineStyle'), 'none')
    assert.equal(await style('.cm-focused', 'backgroundColor', '::after'), rgb(light.accent))
    assert.equal(await style('.cm-gutters'), rgb(light.dim))
    assert.equal(await style('.cm-content', 'caretColor'), rgb(light.ink))
    await theme('dark')
    assert.equal((await colors()).read, rgb('#9cc5fe'))
    await page.evaluate(() => document.documentElement.style.setProperty('--function', '#eeddaa'))
    assert.equal((await colors()).read, rgb('#eeddaa'))
    await theme('dark')
    assert.equal(await page.evaluate(() => original === view.state && view.dom.isConnected && view.hasFocus), true)
    assert.deepEqual(await selection(), before)
    assert.equal(await latest(), source + '\n// note')
    await click('Undo')
    assert.equal(await latest(), source)
  })

  await t.test('Source focus stays compact while typing and follows the keyboard into the read-only split', async () => {
    await mount(sample, 'frame.ts', 203, false, 4)
    const primary = '.glimpse-editor .cm-editor'
    const reference = '.glimpse-reference .cm-editor'
    const check = async selector => {
      await page.locator(selector + '.cm-focused').waitFor()
      assert.equal(await style(selector, 'outlineStyle'), 'none')
      assert.equal(await style(selector, 'backgroundColor', '::after'), rgb('#9cc5fe'))
      assert.equal(await style(selector, 'height', '::after'), '2px')
      assert.equal(await style(selector, 'width', '::after'), '48px')
      assert.equal(await style(selector, 'pointerEvents', '::after'), 'none')
      assert.notEqual(await style(selector + ' .cm-activeLine', 'backgroundColor'), 'rgba(0, 0, 0, 0)')
    }
    await page.evaluate(() => view.focus())
    await page.keyboard.type('x')
    await check(primary)
    assert.equal(await style(primary + ' .cm-content', 'caretColor'), rgb('#d9dce2'))
    await page.keyboard.press('F6')
    assert.equal(await style('[data-level="4"]:focus-visible', 'outlineWidth'), '2px')
    await page.keyboard.press('Escape')
    await page.evaluate(text => jump(undefined, false, undefined, undefined, undefined,
      { path: 'ref.ts', text }), sample)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Tab')
    await check(reference)
    assert.equal(await style(primary, 'content', '::after'), 'none')
    await page.keyboard.press('Shift+Tab')
    await check(primary)
    assert.equal(await style(reference, 'content', '::after'), 'none')
    assert.equal(await latest(), 'x' + sample)
  })

  await t.test('Read-only focus retains a strong outline for increased contrast and forced colors', async () => {
    await mount(sample, 'locked.ts', 204, false, 4, false, false, undefined, undefined, true)
    await page.evaluate(() => view.focus())
    await page.locator('.cm-focused').waitFor()
    assert.equal(await style('.cm-focused', 'backgroundColor', '::after'), rgb('#9cc5fe'))
    assert.equal(await style('.cm-focused .cm-cursor', 'borderLeftColor'), rgb('#d9dce2'))
    try {
      for (const mode of [{ contrast: 'more' }, { contrast: 'no-preference', forcedColors: 'active' }]) {
        await page.emulateMedia(mode)
        assert.equal(await style('.cm-focused', 'outlineStyle'), 'solid')
        assert.equal(await style('.cm-focused', 'outlineWidth'), '2px')
        assert.equal(await style('.cm-focused', 'content', '::after'), 'none')
      }
    } finally {
      await page.emulateMedia({ contrast: null, forcedColors: null })
    }
  })

  await t.test('fold cues stay aligned at larger type and return keyboard focus on reveal', async () => {
    await mount(sample, 'fold-cue.ts', 205, false, 2)
    await theme('light')
    const gutter = '.cm-foldGutter span[data-folded]:visible'
    const fold = page.locator('.glimpse-fold').first()
    await page.evaluate(() => {
      view.dom.closest('.glimpse-editor').style.setProperty('--glimpse-font-size', '20px')
      view.requestMeasure()
    })
    await page.waitForFunction(() => view.contentDOM.querySelector('.cm-line').getBoundingClientRect().height >= 30)
    assert.equal(await style(gutter), rgb(light.accent))
    assert.equal(await style('.glimpse-fold', 'fontSize'), '18px')
    const marker = await page.locator(gutter).first().boundingBox()
    const row = await page.locator('.cm-line').first().boundingBox()
    assert.ok(Math.abs(marker.y + marker.height / 2 - row.y - row.height / 2) < 1)
    const background = () => style('.glimpse-fold', 'backgroundColor')
    await fold.hover()
    const hover = await background()
    assert.notEqual(hover, rgb(light.panel))
    await page.mouse.down()
    assert.notEqual(await background(), hover)
    await page.mouse.move(0, 0)
    await page.mouse.up()
    await fold.focus()
    await page.keyboard.press('Enter')
    assert.equal(await page.locator(gutter).count(), 0)
    assert.ok(await page.evaluate(() => view.hasFocus))
    assert.equal(await latest(), undefined)
    await theme('dark')
  })

  await t.test('folds, reading level, symbol outline and search respond to live colors', async () => {
    await mount(sample, 'folded.ts', 201, false, 2)
    await theme('light')
    assert.equal(await style('.glimpse-fold', 'backgroundColor'), rgb(light.panel))
    assert.equal(await style('.glimpse-fold'), rgb(light.dim))
    assert.equal(await style('[data-level="2"]'), rgb(light.accent))
    await theme('dark')
    assert.equal(await style('.glimpse-fold', 'backgroundColor'), rgb('#181b1f'))
    assert.equal(await page.locator('.glimpse-editor').getAttribute('data-reading-level'), '2')
    await click('Symbol outline')
    await theme('light')
    assert.equal(await style('.glimpse-symbols [aria-current=true]'), rgb(light.accent))
    assert.equal(await style('.glimpse-symbols small'), rgb(light.dim))
    await click('Find')
    const input = page.locator('.cm-search [name=search]')
    await input.pressSequentially('const')
    assert.equal(await style('.cm-searchMatch', 'backgroundColor'), rgb(light.selection))
    assert.equal(await style('.cm-panels', 'backgroundColor'), rgb(light.panel))
    assert.equal(await style('.cm-search .cm-textfield', 'backgroundColor'), rgb(light.bg))
    assert.equal(await style('.cm-search .cm-button', 'backgroundImage'), 'none')
    assert.equal(await style('.cm-search .cm-button'), rgb(light.ink))
    assert.equal(await style('.cm-search [name=search]', 'outlineColor'), rgb(light.accent))
    await theme('dark')
    assert.equal(await input.inputValue(), 'const')
    await input.press('Enter')
    assert.equal(await style('.cm-searchMatch-selected', 'outlineColor'), rgb('#9cc5fe'))
    assert.equal(await style('.cm-searchMatch', 'backgroundColor'), rgb('#304663'))
    assert.equal(await style('.cm-search .cm-textfield'), rgb('#d9dce2'))
    await page.keyboard.press('Escape')
  })

  await t.test('diagram colors update with evidence open under reduced motion', async () => {
    await theme('dark')
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await mount('function render() { return read() }', 'graph.js', 202, false, 4, true)
    await page.evaluate(() => showDiagram(contexts.at(-1)))
    try {
      await page.locator('.relation-branches button').click()
      assert.equal(await style('.relation-node'), rgb('#ffa0a0'))
      await theme('light')
      assert.equal(await style('.block-diagram', 'backgroundColor'), rgb(light['diagram-bg']))
      assert.equal(await style('.relation-node', 'backgroundColor'), rgb(light['node-bg']))
      assert.equal(await style('.relation-node small'), rgb(light['node-label']))
      assert.equal(await style('.relation-edges path', 'stroke'), rgb(light.connector))
      assert.equal(await style('.relation-edges .chosen', 'stroke'), rgb(light['active-path']))
      await theme('dark')
      assert.equal(await style('.relation-edges .chosen', 'stroke'), rgb('#99bcfa'))
      await page.locator('.relation-graph > .relation-item > .relation-node').click()
      await theme('light')
      assert.equal(await style('.relation-details code'), rgb(light.ink))
    } finally {
      await theme('dark')
      await page.evaluate(() => closeDiagram())
      await page.emulateMedia({ reducedMotion: null })
    }
  })
}
