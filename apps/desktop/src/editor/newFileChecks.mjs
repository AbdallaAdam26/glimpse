import assert from 'node:assert/strict'

export async function newFileChecks(t, page, { mount, click, key, latest }) {
  const create = path => mount('', path, 1601, true, 1, false, false, undefined, undefined, false,
    undefined, { line: 8, column: 3, level: 1 }, true, true)
  const level = () => page.locator('.glimpse-editor').getAttribute('data-reading-level')
  const outline = () => page.evaluate(() => outlines.at(-1))

  for (const [path, source] of [
    ['new.js', 'function run() {\n  return 1\n}'],
    ['new.ts', 'function run(): number {\n  return 1\n}'],
    ['new.py', 'def run():\n    return 1'],
    ['new.txt', 'function run() {\n  return 1\n}'],
  ]) {
    await t.test(path + ' starts ready for input and undo from an Outline default', async () => {
      await create(path)
      assert.equal(await level(), '4')
      assert.deepEqual(await page.evaluate(() => positions), [{ line: 1, column: 1, level: 4 }])
      assert.ok(await page.evaluate(() => view.hasFocus))
      assert.equal(await latest(), undefined)
      await key('1')
      assert.equal(await latest(), '1')
      await key('ControlOrMeta+z')
      assert.equal(await latest(), '')
      await page.keyboard.insertText(source)
      assert.equal(await latest(), source)
      assert.equal(await page.evaluate(() => foldCount()), 0)
      if (path.endsWith('.txt')) {
        assert.deepEqual(await outline(), [])
      } else {
        await page.waitForFunction(() => outlines.at(-1)?.[0]?.name === 'run')
        await click('Summary')
        assert.equal(await page.evaluate(() => foldCount()), 1)
        await page.evaluate(() => jump())
        assert.equal(await level(), '2')
        await click('Source')
        assert.equal(await page.evaluate(() => foldCount()), 0)
      }
      await click('Undo')
      assert.equal(await latest(), '')
      assert.deepEqual(await outline(), [])
    })
  }

  await t.test('new file respects live read-only access without losing edits or history', async () => {
    await create('locked.ts')
    await key('x')
    await page.evaluate(() => lock(true))
    await key('y')
    await key('ControlOrMeta+z')
    assert.equal(await latest(), 'x')
    await page.evaluate(() => lock(false))
    await key('ControlOrMeta+z')
    assert.equal(await latest(), '')
    await key('z')
    assert.equal(await latest(), 'z')
  })

  await t.test('existing empty files retain the chosen level and normal focus behavior', async () => {
    await mount('', 'existing.ts', 1602, true, 1)
    assert.equal(await level(), '1')
    assert.ok(await page.evaluate(() => !view.hasFocus))
    await mount('', 'existing.ts', 1603)
    assert.equal(await level(), '3')
    assert.ok(await page.evaluate(() => !view.hasFocus))
    assert.equal(await latest(), undefined)
  })
}
