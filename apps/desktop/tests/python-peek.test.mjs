import assert from 'node:assert/strict'
import test from 'node:test'
import { link, openReferenceWorkspace } from './referenceFixture.mjs'

const source = [
  'from .helpers import foo as bar',
  'from library import outside',
  'from ..parent import above',
  'from .nested.child import deep',
  'from .helpers import unused',
  '',
  'def run(value):',
  '    return bar(outside(above(deep(value))))',
  '',
  'def other():',
  '    return 1',
].join('\n')
const target = { relativePath: 'pkg/helpers.py', text: '# foo\r\ndef foo(value):\r\n    return value + 1\r\n' }
const args = { id: 'root', fromPath: '/project/pkg/main.py', specifier: '.helpers' }

async function inspect(t, width = 1120, file = 'pkg/main.py') {
  const app = await openReferenceWorkspace(t, width, file, source, target)
  const { page, primary, key } = app
  await primary.getByText('run', { exact: true }).click()
  await key('F8')
  const panel = page.locator('#context')
  await panel.getByRole('button', { name: /Show run/ }).waitFor()
  const button = panel.getByRole('button', { name: 'Peek bar' })
  return { ...app, panel, button }
}

test('Python alias peeks on demand and selects the original name in fresh sibling source at narrow width', async t => {
  const { page, primary, key, click, panel, button, requests, peek, reference, selected, refresh, pane, status, errors } =
    await inspect(t, 360)
  await button.waitFor()
  assert.equal(await panel.getByRole('button', { name: /^Peek / }).count(), 1)
  assert.equal(await button.getAttribute('title'), '.helpers · L1')
  await primary.focus()
  await key('ArrowDown')
  await key('End')
  await page.keyboard.insertText(' + 2')
  await status('Unsaved')
  await button.focus()
  assert.deepEqual(await requests('peek_workspace_import'), [])
  await key('Enter')
  await link(peek).waitFor()
  assert.equal(await peek.locator('bdi').innerText(), target.relativePath)
  assert.deepEqual(await peek.locator('.peek-line small').allTextContents(), ['2', '3'])
  assert.deepEqual(await peek.locator('code').allTextContents(), ['def foo(value):', '    return value + 1'])
  await page.evaluate(() => { window.definition.text = '# moved\r\n' + window.definition.text })
  await link(peek).press('Space')
  await reference.waitFor()
  assert.equal(await selected(), 'foo')
  assert.match(await reference.locator('.cm-activeLine').innerText(), /def foo/)
  assert.match(await reference.innerText(), /^# moved/)
  assert.equal(await reference.getAttribute('contenteditable'), 'false')
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
  assert.deepEqual(await requests('peek_workspace_import'), [args, args])
  assert.deepEqual(await requests('read_workspace_reference'), [])
  await page.evaluate(() => { window.definition.text += '\ndef foo(other): return other' })
  await refresh()
  await pane.getByRole('alert').waitFor()
  assert.equal(await reference.count(), 0)
  await click('Close reference')
  assert.match(await primary.innerText(), /\+ 2/)
  await click('Undo')
  await status('Saved')
  assert.equal((await primary.locator('.cm-line').allTextContents()).join('\n'), source)
  assert.deepEqual(errors, [])
})

test('Python rejects wrong siblings and ignores late Peek and reference reads after navigating or editing', async t => {
  const { page, primary, button, panel, key, peek, pane, requests, errors } = await inspect(t)
  await page.evaluate(() => { window.definition.relativePath = 'other/helpers.py' })
  await button.click()
  await peek.getByText(/Couldn’t read/).waitFor()
  assert.equal(await link(peek).count(), 0)
  assert.doesNotMatch(await peek.innerText(), /def foo/)
  await button.click()
  await page.evaluate(target => { window.definition = target; window.delay = 'peek_workspace_import' }, target)
  await button.click()
  await page.waitForFunction(() => !!window.release)
  await primary.getByText('other', { exact: true }).click()
  await panel.getByRole('button', { name: /Show other/ }).waitFor()
  await page.evaluate(() => { window.delay = null; window.release(); delete window.release })
  await primary.getByText('run', { exact: true }).click()
  await button.waitFor()
  assert.equal(await peek.count(), 0)
  await button.click()
  await link(peek).waitFor()
  await page.evaluate(() => { window.delay = 'peek_workspace_import' })
  await link(peek).click()
  await page.waitForFunction(() => !!window.release)
  await primary.focus()
  await key('End')
  await page.keyboard.insertText(' ')
  await pane.waitFor({ state: 'hidden' })
  await page.evaluate(() => window.release())
  await button.waitFor()
  assert.equal(await pane.count(), 0)
  assert.equal(await peek.count(), 0)
  assert.deepEqual(await requests('peek_workspace_import'), Array(4).fill(args))
  assert.deepEqual(errors, [])
})

test('stubs and non-sibling spellings never expose Python Peek', async t => {
  const { page, panel, requests, errors } = await inspect(t, 900, 'pkg/main.pyi')
  assert.equal(await panel.getByRole('button', { name: /^Peek / }).count(), 0)
  const guarded = await page.evaluate(async () => {
    const { relativeSource } = await import('/src/context/peek.ts')
    return relativeSource('main.py', '._data2') &&
      ['.', 'elsewhere', '.foo.bar', './helpers', '../helpers', '..helpers', '.1name', '.naïve',
        '.helpers.py', '.main', '.a-b', '.x/y', '.x\n'].every(name => !relativeSource('main.py', name)) &&
      ['main.pyi', 'main.ts', 'main.txt'].every(file => !relativeSource(file, '.helpers'))
  })
  assert.ok(guarded)
  assert.deepEqual(await requests('peek_workspace_import'), [])
  assert.deepEqual(errors, [])
})
