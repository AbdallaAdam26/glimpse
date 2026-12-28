import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const next = 'Next syntax issue'
const previous = 'Previous syntax issue'
const script = 'const ok = 1;\nconst first = ;\nconst middle = 2;\nconst last = ;'

test('syntax commands focus the parser position and follow unsaved corrections', async t => {
  const { command, page, editor, active, status, calls, errors } = await openReader(t, '/tmp/example.ts', script)
  const feedback = page.locator('.glimpse-editor').getByRole('status')
  await command(next)
  await feedback.filter({ hasText: 'Parser issue 1 of 2 · Line 2, column 15' }).waitFor()
  assert.equal(await active.innerText(), 'const first = ;')
  assert.ok(await editor.evaluate(el => document.activeElement === el))
  await page.keyboard.type('0')
  await status('Unsaved')
  assert.equal(await active.innerText(), 'const first = 0;')
  await command(next)
  await feedback.filter({ hasText: 'Parser issue 1 of 1 · Line 4' }).waitFor()
  assert.equal(await active.innerText(), 'const last = ;')
  await page.keyboard.type('1')
  await command(previous)
  await feedback.filter({ hasText: 'No parser issues found' }).waitFor()
  assert.equal(await active.innerText(), 'const last = 1;')
  await status('Unsaved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

for (const [ext, text] of [
  ['js', script],
  ['py', 'ok = 1\nfirst = )\nmiddle = 2\nlast = )'],
  ['rs', 'fn main() {\n    let first = ;\n    let middle = 2;\n    let last = ;\n}'],
]) {
  test('read-only .' + ext + ' jumps both ways without changing the buffer', async t => {
    const { command, editor, active, calls, errors } = await openReader(t, '/tmp/example.' + ext, text, true)
    await command(next)
    assert.match(await active.innerText(), /first/)
    await command(next)
    assert.match(await active.innerText(), /last/)
    await command(previous)
    assert.match(await active.innerText(), /first/)
    await command(previous)
    assert.match(await active.innerText(), /last/)
    assert.ok(await editor.evaluate(el => document.activeElement === el))
    assert.equal(await editor.getAttribute('contenteditable'), 'false')
    assert.equal(await editor.innerText(), text)
    assert.deepEqual(await calls(), [['open_file', {}]])
    assert.deepEqual(errors, [])
  })
}
