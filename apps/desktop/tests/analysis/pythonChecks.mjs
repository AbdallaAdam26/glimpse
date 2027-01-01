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

  await t.test('Python stubs, malformed declarations and language boundaries', async () => {
    await mount('class API:\n    @classmethod\n    def read(cls) -> int: ...\n', 'api.PYI', 903, true, 2)
    assert.deepEqual(await outline(), [
      { name: 'API', kind: 'class', line: 1, endLine: 3 },
      { name: 'read', kind: 'method', line: 3, endLine: 3 },
    ])
    await mount('def bad(x\n  pass\n\ndef ok():\n  pass', 'bad.py', 904, true, 2)
    assert.deepEqual(await outline(), [{ name: 'ok', kind: 'function', line: 4, endLine: 5 }])
    assert.deepEqual(await page.evaluate(() =>
      ['x.py', 'x.pyi', 'x.mjs', 'x.tsx', 'x.pyc', 'x.py.txt'].map(supportsReading)),
    [true, true, true, true, false, false])
    await mount('function read() { return 1 }', 'read.js', 905, true, 2, true)
    assert.deepEqual(await outline(), [{ name: 'read', kind: 'function', line: 1, endLine: 1 }])
    await page.waitForFunction(() => contexts.at(-1)?.name === 'read')
  })
}
