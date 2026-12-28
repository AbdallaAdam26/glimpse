import assert from 'node:assert/strict'

const source = [
  '@register', 'class Reader:', '    @staticmethod', '    async def load(',
  '        path: str,', '    ) -> str:', '        """Read one item. Extra detail."""',
  '        def clean(value):', '            return value.strip()', '        if not path:',
  '            raise ValueError()', '        value = await fetch(path)', '        result = clean(value)',
  '        return result', '', 'def café():', '    return "def fake():"', '',
].join('\r\n')

export async function pythonChecks(t, page, { mount, click, key, latest, selection }) {
  const outline = () => page.evaluate(() => outlines.at(-1))
  const content = () => page.locator('.cm-content').innerText()
  const line = () => page.evaluate(() => view.state.doc.lineAt(view.state.selection.main.head).number)

  await t.test('Python decorated declarations, nested navigation and structural density', async () => {
    await mount(source, 'reader.py', 901, true, 1, true)
    assert.deepEqual(await outline(), [
      { name: 'Reader', kind: 'class', line: 2, endLine: 14 },
      { name: 'load', kind: 'method', line: 4, endLine: 14 },
      { name: 'clean', kind: 'function', line: 8, endLine: 9 },
      { name: 'café', kind: 'function', line: 16, endLine: 17 },
    ])
    const rows = page.locator('.glimpse-symbols button')
    assert.equal(await rows.count(), 4)
    await click('Summary')
    assert.match(await content(), /@staticmethod\s+async def load\(\s+path: str,\s+\) -> str:/)
    assert.equal(await page.locator('.glimpse-doc').innerText(), 'Read one item.')
    assert.doesNotMatch(await content(), /Extra detail|def clean|return result/)
    await click('Preview')
    assert.match(await content(), /if not path:[\s\S]*await fetch[\s\S]*return result/)
    assert.doesNotMatch(await content(), /result = clean/)
    await click('Source')
    assert.deepEqual(await page.locator('.cm-line').allTextContents(), source.split('\r\n'))
    await click('Symbol outline')
    await rows.filter({ hasText: 'clean' }).click()
    assert.equal(await line(), 8)
    await key('F6')
    await key('Space')
    assert.doesNotMatch(await content(), /return value.strip/)
    await key('k')
    assert.equal(await line(), 4)
    await key('j')
    assert.equal(await line(), 8)
    await key('Escape')
    await page.evaluate(() => jump({ line: 9, requestId: 1 }))
    assert.match(await content(), /return value.strip/)
    assert.equal(await page.evaluate(() => contexts.at(-1)?.name), 'clean')
    assert.equal(await latest(), undefined)
  })

  await t.test('Python folded edits reveal first and undo restores CRLF and declarations', async () => {
    await mount(source, 'edit.py', 902, true, 2)
    await page.evaluate(() => { view.focus(); select([[view.state.doc.length, 0]]) })
    const before = await selection()
    await key('Backspace')
    await page.locator('.glimpse-review').waitFor()
    assert.deepEqual(await selection(), before)
    assert.equal(await latest(), undefined)
    assert.equal(await page.evaluate(() => foldCount()), 0)
    await key('Backspace')
    assert.equal(await latest(), '')
    await page.waitForFunction(() => outlines.at(-1)?.length === 0)
    await click('Undo')
    assert.equal(await latest(), source)
    await page.waitForFunction(() => outlines.at(-1)?.length === 4)
  })

  await t.test('Python keyboard toggle reveals a documented body from Summary', async () => {
    await mount('def read():\n    "Read."\n    return data\n', 'toggle.py', 907, true, 2)
    assert.doesNotMatch(await content(), /return data/)
    await page.evaluate(() => view.focus())
    await key('F6')
    await key('Space')
    assert.match(await content(), /return data/)
    await key('Escape')
    assert.equal(await latest(), undefined)
  })

  await t.test('Python accepts only standalone literal docstrings', async () => {
    await mount([
      'def tuple_value():', '    "Not documentation.", 1', '    return 1',
      'def formatted():', '    f"Hello {name}"', '    return name',
      'def documented():', '    # before', '    r"First sentence. Next sentence."', '    pass',
    ].join('\n'), 'docs.py', 906, true, 2)
    assert.deepEqual(await page.locator('.glimpse-doc').allTextContents(), ['First sentence.'])
  })

  await t.test('Python stubs, malformed declarations and language boundaries', async () => {
    await mount('class API:\n    @classmethod\n    def read(cls) -> int: ...\n', 'api.PYI', 903, true, 2)
    assert.deepEqual(await outline(), [
      { name: 'API', kind: 'class', line: 1, endLine: 3 },
      { name: 'read', kind: 'method', line: 3, endLine: 3 },
    ])
    assert.equal(await page.evaluate(() => foldCount()), 1)
    await mount('def bad(x\n  pass\n\ndef ok():\n  pass', 'bad.py', 904, true, 2)
    assert.deepEqual(await outline(), [{ name: 'ok', kind: 'function', line: 4, endLine: 5 }])
    assert.equal(await page.evaluate(() => foldCount()), 1)
    assert.deepEqual(await page.evaluate(() =>
      ['x.py', 'x.pyi', 'x.mjs', 'x.tsx', 'x.pyc', 'x.py.txt'].map(supportsReading)),
    [true, true, true, true, false, false])
    await mount('function read() { return 1 }', 'read.js', 905, true, 2, true)
    assert.deepEqual(await outline(), [{ name: 'read', kind: 'function', line: 1, endLine: 1 }])
    await page.waitForFunction(() => contexts.at(-1)?.name === 'read')
  })
}
