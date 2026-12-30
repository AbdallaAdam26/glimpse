import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'
import { openReader } from './readerFixture.mjs'

const focused = locator => locator.evaluate(el => el === document.activeElement)
const fits = locator => locator.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth)

for (const width of [1120, 320]) {
  test('sample heading keeps the signature optional and the declaration jump intact at ' + width, async t => {
    const { page, editor, click, key, calls, errors } = await start(t, '', width)
    await page.setViewportSize({ width, height: 690 })
    await click('Explore sample')
    await editor.locator('.glimpse-file-summary').nth(2).waitFor()
    await key('F8')
    const panel = page.getByRole('complementary', { name: 'Context' })
    const heading = panel.getByRole('heading', { name: 'validateSession · L6–13' })
    const jump = heading.getByRole('button', { name: 'Show validateSession at line 6' })
    const toggle = panel.getByRole('button', { name: 'Show signature' })
    const signature = 'function validateSession(key: string, cache: Map<string, string>, now: number)'
    const code = panel.getByText(signature, { exact: true })
    assert.equal(await jump.locator('code').innerText(), 'validateSession')
    assert.equal(await code.count(), 0)
    assert.ok(await fits(heading))
    assert.ok(await heading.evaluate(el => el.offsetHeight < 40))
    const tab = page.context().browser().browserType().name() === 'webkit' ? 'Alt+Tab' : 'Tab'
    await key(tab)
    assert.ok(await focused(jump))
    await key(tab)
    assert.ok(await focused(toggle))
    await key('Space')
    await code.waitFor()
    const hide = panel.getByRole('button', { name: 'Hide signature' })
    assert.ok(await focused(hide))
    assert.equal(await hide.getAttribute('aria-expanded'), 'true')
    assert.ok(await fits(panel.locator('section')))
    await key('Escape')
    assert.ok(await focused(toggle))
    assert.equal(await code.count(), 0)
    await toggle.click()
    await code.waitFor()
    await click('Next block')
    await panel.getByRole('heading', { name: /readCache/ }).waitFor()
    assert.equal(await code.count(), 0)
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
    await click('Previous block')
    await jump.waitFor()
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
    await panel.getByRole('button', { name: /^Block summary/ }).press('Enter')
    const active = editor.locator('.cm-activeLine')
    assert.match(await active.innerText(), /typeof session/)
    await jump.press('Enter')
    assert.ok(await focused(editor))
    assert.match(await active.innerText(), /function validateSession/)
    await key('Alt+ArrowLeft')
    assert.match(await active.innerText(), /typeof session/)
    assert.deepEqual(await calls(), [])
    assert.deepEqual(errors, [])
  })
}

for (const [file, startLine, parameter, ending, body] of [
  ['long.ts', 'export function read(', 'valueN: { key: string },', '): number', ' { return 1 }'],
  ['long.py', 'def read(', 'valueN: dict[str, int],', ') -> int:', '\n    return 1'],
  ['long.rs', 'pub fn read(', 'valueN: Option<usize>,', ') -> usize', ' { 1 }'],
]) {
  test(file + ' discloses the complete multiline signature and clears stale text on edit', async t => {
    const signature = [startLine, ...Array.from({ length: 16 }, (_, i) =>
      '    ' + parameter.replace('N', String(i))), ending].join('\n')
    assert.ok(signature.length > 320)
    const { page, editor, key, click, status, calls, errors } = await openReader(t, '/demo/' + file, signature + body)
    await page.setViewportSize({ width: 320, height: 690 })
    await key('F8')
    const panel = page.locator('#context')
    const toggle = panel.getByRole('button', { name: 'Show signature' })
    const code = panel.locator('.declaration-signature code')
    await toggle.press('Enter')
    assert.equal(await code.textContent(), signature)
    assert.ok(await fits(panel.locator('section')))
    await editor.getByText('value0', { exact: true }).dblclick()
    await page.keyboard.insertText('edited')
    await status('Unsaved')
    await code.waitFor({ state: 'detached' })
    await click('Show signature')
    assert.equal(await code.textContent(), signature.replace('value0', 'edited'))
    await editor.focus()
    await key('ControlOrMeta+z')
    await status('Saved')
    await code.waitFor({ state: 'detached' })
    await toggle.press('Space')
    assert.equal(await code.textContent(), signature)
    assert.deepEqual(await calls(), [['open_file', {}]])
    assert.deepEqual(errors, [])
  })
}

test('long block names leave room for context and the signature reveals the full name', async t => {
  const name = 'longName'.repeat(11)
  const { page, key, click, errors } = await launch(t, 'function ' + name + '() { return 1 }',
    980, { defaultLevel: 3, fontSize: 24 })
  await key('F8')
  const panel = page.locator('#context')
  const jump = panel.getByRole('button', { name: 'Show ' + name + ' at line 1' })
  for (const width of [980, 320]) {
    await page.setViewportSize({ width, height: 540 })
    await jump.waitFor()
    assert.ok(await jump.locator('code').evaluate(node =>
      node.clientHeight <= Math.ceil(parseFloat(getComputedStyle(node).lineHeight) * 2)))
    await click('Show signature')
    assert.ok((await panel.locator('.declaration-signature code').innerText()).includes(name))
    assert.ok(await fits(panel))
    await click('Hide signature')
  }
  assert.deepEqual(errors, [])
})
