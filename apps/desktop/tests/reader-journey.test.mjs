import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { start } from './fixture.mjs'

const directory = new URL('../../../tests/fixtures/reader/', import.meta.url)
const expected = JSON.parse(await readFile(new URL('expected.json', directory), 'utf8'))
const path = fileURLToPath(new URL(expected.file, directory))

test('reader follows session definitions across densities and returns to unchanged call sites', async t => {
  const bytes = await readFile(path)
  const text = bytes.toString('utf8')
  const ending = text.includes('\r\n') ? '\r\n' : '\n'
  const lines = text.split(ending)
  const { page, editor, key, click, calls, status, errors } = await start(t, text, 1280, { defaultLevel: 3, fontSize: 14 })
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.evaluate(path => { window.next.path = path }, path)
  await key('Control+o')
  await editor.waitFor()
  const original = await editor.elementHandle()
  const active = editor.locator('.cm-activeLine')
  const context = page.getByRole('complementary', { name: 'Context' })
  const steps = expected.calls.filter(call => call.targetLine !== undefined)

  assert.deepEqual(steps.map(({ caller, callee }) => [caller, callee]), [
    ['requireAuth', 'validateSession'], ['validateSession', 'readCache'],
  ])

  async function checkBlock(name) {
    const symbol = expected.symbols.find(item => item.name === name)
    const { line, endLine } = symbol
    const declaration = context.getByRole('button', { name: 'Show ' + name + ' at line ' + line, exact: true })
    await declaration.waitFor()
    assert.equal(await declaration.locator('span').last().textContent(), 'L' + line + '–' + endLine)
    await click('Preview context')
    const preview = context.getByRole('region', { name: 'Context preview' })
    assert.equal(await preview.locator('pre').textContent(), lines.slice(line - 1, endLine).join(ending))
    await key('Escape')
    await preview.waitFor({ state: 'hidden' })
    const evidence = context.getByRole('button', { name: /^call / })
    const actual = await evidence.evaluateAll(nodes => nodes.map(node => node.getAttribute('aria-label')))
    assert.deepEqual(actual, expected.calls.filter(call => call.caller === name)
      .map(call => 'call ' + call.callee + ', line ' + call.line))
  }

  await click('Outline')
  const outline = page.getByRole('navigation', { name: 'Outline' })
  const rows = outline.getByRole('button')
  await rows.first().waitFor()
  assert.deepEqual(await rows.evaluateAll(buttons => buttons.map(button => button.title)),
    expected.symbols.map(s => s.kind + ' ' + s.name + ' · ' + s.line + '–' + s.endLine))
  await rows.filter({ hasText: 'requireAuth' }).click()
  await click('Context')
  await checkBlock('requireAuth')

  for (const { callee, line, targetLine } of steps) {
    await click('call ' + callee + ', line ' + line)
    assert.equal(await active.textContent(), lines[line - 1])
    await click('Go to definition of ' + callee + ' at line ' + targetLine)
    assert.ok((await active.textContent()).startsWith(lines[targetLine - 1]))
    await checkBlock(callee)
    if (callee === 'validateSession') {
      await click('Summary')
      assert.doesNotMatch(await editor.innerText(), /const session = readCache/)
      assert.ok((await active.textContent()).startsWith(lines[targetLine - 1]))
      await checkBlock(callee)
      await click('Source')
      assert.match(await editor.innerText(), /const session = readCache/)
      assert.equal(await active.textContent(), lines[targetLine - 1])
    }
  }

  for (const { caller, line } of steps.reverse()) {
    await click('Summary')
    assert.ok(!(await editor.innerText()).includes(lines[line - 1].trim()))
    await click('Back')
    assert.equal(await active.textContent(), lines[line - 1])
    assert.ok(await editor.evaluate(node => document.activeElement === node))
    await checkBlock(caller)
  }

  await click('Source')
  const rendered = await editor.locator('.cm-line').allTextContents()
  assert.deepEqual(Buffer.from(rendered.join(ending)), bytes)
  assert.ok(await original.evaluate(node => node === document.querySelector('.cm-content')))
  await status('Saved')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(await readFile(path), bytes)
  assert.deepEqual(errors, [])
})
