import assert from 'node:assert/strict'

export async function isolationChecks(t, page, { mount, key }) {
  const viewer = page.getByRole('textbox', { name: 'Isolated source' })
  const host = page.locator('.glimpse-isolated')
  let id = 8100
  async function open(path, text) {
    await mount(text, path, ++id, false, 4, true)
    await page.evaluate(() => {
      const pos = view.state.doc.toString().indexOf('café')
      select([[pos, pos]])
    })
    await page.waitForFunction(() => contexts.at(-1)?.name === 'café')
    await page.evaluate(args => isolate(...args), [path, text])
    await viewer.waitFor()
  }

  await t.test('Isolated source keeps exact mixed endings, Unicode, absolute lines and only the active declaration', async () => {
    for (const [path, prefix, body, suffix] of [
      ['a.js', 'const outside = "🌱"; ', 'function café() {\r\n  return "🍃"\r}', ' function hidden() {}'],
      ['a.ts', 'class Box { ', 'café(): number {\r\n  return 1\n}', ' hidden() {} }'],
      ['a.py', 'class Box:\r\n    ', '@logged\r\n    def café(self):\r        return "🍃"', '\n    def hidden(self): pass'],
      ['a.rs', 'impl Box { ', '#[inline]\r\nfn café() {\r  run();\n}', ' fn hidden() {} }'],
    ]) {
      const text = '\r\n'.repeat(10) + prefix + body + suffix
      const start = path === 'a.py' ? 12 : 11
      await open(path, text)
      assert.equal(await page.evaluate(() => isolatedText()), body)
      assert.ok(await host.locator('.cm-line span').count() > 0)
      assert.doesNotMatch(await host.innerText(), /hidden|outside|class Box|impl Box/)
      const numbers = await host.locator('.cm-lineNumbers .cm-gutterElement:visible').allTextContents()
      assert.deepEqual(numbers, body.split(/\r\n?|\n/).map((_, i) => String(start + i)))
      assert.equal(await viewer.getAttribute('aria-readonly'), 'true')
      assert.ok(await viewer.evaluate(el => el === document.activeElement))
      await key('x')
      await key('Backspace')
      await page.evaluate(() => island.dispatch({ changes: { from: 0, insert: 'x' }, filter: false }))
      await key('ArrowDown')
      await key('Enter')
      assert.deepEqual(await page.evaluate(() => [jumps, isolatedText(), sourceState()[0], changes]),
        [[start + 1], body, text, []])
      await page.evaluate(() => isolate())
    }
  })

  await t.test('Local Find searches only the isolated block and takes the first Escape', async () => {
    await open('a.ts', 'function café() {\n  work()\n  finish()\n}\nfunction hidden() {}')
    await key('ControlOrMeta+f')
    const input = host.locator('input[name=search]')
    await input.pressSequentially('finish')
    await key('Enter')
    assert.deepEqual(await page.evaluate(() => {
      const { from, to } = island.state.selection.main
      return [island.state.sliceDoc(from, to), jumps]
    }), ['finish', []])
    assert.equal(await host.locator('input[name=replace]').count(), 0)
    await key('Escape')
    await input.waitFor({ state: 'detached' })
    assert.deepEqual(await page.evaluate(() => [escapes, island.hasFocus]), [0, true])
    await key('Enter')
    await key('Escape')
    assert.deepEqual(await page.evaluate(() => [jumps, escapes]), [[3], 1])
    await page.evaluate(() => isolate())
  })

  await t.test('Malformed syntax never falls back to the full document', async () => {
    const text = 'function café() { const bad = ; } function hidden() {}'
    await mount(text, 'a.js', ++id, false, 4, true)
    await page.waitForFunction(() => contexts.at(-1)?.name === 'café')
    assert.ok(await page.evaluate(text => isolate('a.js', text), text))
    assert.equal(await host.count(), 0)
    await page.evaluate(() => isolate())
  })

  await t.test('Isolation removes stale content and rejects forged, missing and malformed ranges', async () => {
    const text = 'function café() { work() } function hidden() {}'
    await open('a.js', text)
    const results = await page.evaluate(text => {
      const block = contexts.at(-1)
      const render = (source = text, value = block, path = 'a.js') => !!isolate(path, source, value) && !island
      const stale = render(text.replace('work', 'next'))
      const wrongPath = render(text, block, 'b.js')
      const cloned = render(text, { ...block })
      block.line++
      const wrongLine = render()
      block.line--
      const [range] = block.sourceRanges
      block.sourceRanges = []
      const missing = render()
      block.sourceRanges = [range, range]
      const duplicate = render()
      block.sourceRanges = [{ ...range, to: text.length }]
      return { stale, wrongPath, cloned, wrongLine, missing, duplicate, expanded: render() }
    }, text)
    assert.deepEqual(results, { stale: true, wrongPath: true, cloned: true, wrongLine: true, missing: true, duplicate: true, expanded: true })
    assert.equal(await host.count(), 0)
    await page.evaluate(() => isolate())
  })
}
