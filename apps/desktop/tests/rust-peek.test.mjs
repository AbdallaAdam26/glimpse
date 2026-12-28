import assert from 'node:assert/strict'
import test from 'node:test'
import { link, openReferenceWorkspace } from './referenceFixture.mjs'

const source = 'mod helper;\nuse self::helper::run;\nfn start() { run(); }'
const file = { relativePath: 'src/helper.rs', text: 'fn private() {}\r\npub fn run() {}' }
const peekCommand = 'peek_workspace_import'
const resolve = 'resolve_workspace_imports'
const specifier = 'self::helper'

async function inspect(t, name = 'main.rs', text = source, width = 1100) {
  const app = await openReferenceWorkspace(t, width, 'src/' + name, text, file)
  const { page, primary, key } = app
  await primary.getByText('start', { exact: true }).click()
  await key('F8')
  const panel = page.locator('#context')
  await panel.getByRole('button', { name: /Show start/ }).waitFor()
  const button = panel.getByRole('button', { name: 'Peek run', exact: true })
  const map = panel.getByRole('region', { name: 'Dependencies for start' })
  return { ...app, button, map, panel }
}

test('Rust Evidence reads one sibling on demand and reference rechecks its path and fresh declaration', async t => {
  const { page, primary, button, panel, peek, reference, pane, selected, refresh, requests, errors } =
    await inspect(t, 'main.rs', source, 360)
  assert.equal(await button.getAttribute('title'), 'self::helper · L2')
  assert.doesNotMatch(await panel.innerText(), /workspace callers/i)
  assert.deepEqual(await requests(peekCommand), [])
  await button.press('Enter')
  await link(peek).waitFor()
  assert.equal(await peek.locator('bdi').innerText(), file.relativePath)
  assert.deepEqual(await peek.locator('code').allTextContents(), ['pub fn run() {}'])
  assert.equal(await peek.locator('.peek-line small').innerText(), '2')
  await page.evaluate(() => { window.definition.text = '\n' + window.definition.text })
  await link(peek).press('Space')
  assert.equal(await selected(), 'run')
  assert.equal(await reference.locator('.cm-activeLine').innerText(), 'pub fn run() {}')
  assert.equal(await reference.getAttribute('contenteditable'), 'false')
  await page.evaluate(() => { window.definition.relativePath = 'src/helper/mod.rs' })
  await refresh()
  await pane.getByRole('alert').filter({ hasText: /target changed/ }).waitFor()
  assert.equal(await reference.count(), 0)
  assert.equal(await primary.innerText(), source)
  assert.deepEqual(await requests(peekCommand), Array(3).fill({ id: 'root', fromPath: '/project/src/main.rs', specifier }))
  assert.deepEqual(await requests(resolve), [])
  assert.deepEqual(errors, [])
})

test('Rust Dependencies resolves only on request and rejects changed or ambiguous siblings', async t => {
  const { page, map, panel, click, peek, requests, primary, errors } = await inspect(t, 'mod.rs')
  await click('Diagram')
  assert.deepEqual(await requests(resolve), [])
  await page.evaluate(() => { window.batch = ['src/other.rs'] })
  await click('Dependencies')
  await panel.getByRole('alert').waitFor()
  await page.evaluate(() => { window.batch = [null] })
  await click('Retry')
  await map.getByText('Unresolved').waitFor()
  const item = map.getByRole('button', { name: /run/ })
  await item.click()
  assert.equal(await map.getByRole('button', { name: 'Peek' }).count(), 0)
  await click('Relationships')
  await page.evaluate(file => {
    window.batch = [file.relativePath]
    window.definition.relativePath = 'other/helper.rs'
  }, file)
  await click('Dependencies')
  await item.press('Enter')
  assert.deepEqual(await requests(peekCommand), [])
  await click('Peek')
  await peek.getByText(/changed or unavailable/).waitFor()
  assert.equal(await link(peek).count(), 0)
  assert.doesNotMatch(await peek.innerText(), /pub fn/)
  await click('Peek')
  await page.evaluate(file => { window.definition = file }, file)
  await click('Peek')
  await link(peek).waitFor()
  await click('Show import at line 2')
  await primary.locator('.cm-activeLine').filter({ hasText: 'use self::helper::run;' }).waitFor()
  await click('Back')
  await primary.locator('.cm-activeLine').filter({ hasText: 'fn start' }).waitFor()
  assert.deepEqual(await requests(resolve), Array(3).fill({ id: 'root', fromPath: '/project/src/mod.rs', specifiers: [specifier] }))
  assert.deepEqual(errors, [])
})

test('Rust Evidence hides wrong paths, private and duplicate declarations and ignores late replies after edits', async t => {
  const { page, button, peek, primary, key, requests, errors } = await inspect(t, 'lib.rs')
  for (const target of [
    { ...file, relativePath: 'other/helper.rs' },
    { ...file, text: 'fn run() {}' },
    { ...file, text: 'pub fn run() {}\npub fn run() {}' },
  ]) {
    await page.evaluate(target => { window.definition = target }, target)
    await button.click()
    await peek.getByText(/Couldn’t read|No matching definition/).waitFor()
    assert.equal(await link(peek).count(), 0)
    assert.equal(await peek.locator('code').count(), 0)
    await button.click()
  }
  await page.evaluate(file => { window.definition = file; window.delay = 'peek_workspace_import' }, file)
  await button.click()
  await page.waitForFunction(() => !!window.release)
  await primary.focus()
  await key('Home')
  await page.keyboard.insertText(' ')
  await peek.waitFor({ state: 'detached' })
  await page.evaluate(() => window.release())
  await button.waitFor()
  assert.equal(await peek.count(), 0)
  assert.equal((await requests(peekCommand)).length, 4)
  assert.deepEqual(errors, [])
})

test('other Rust filenames and invalid sibling paths expose no lookup or caller controls', async t => {
  const { click, page, panel, requests, errors } = await inspect(t, 'other.rs')
  assert.doesNotMatch(await panel.innerText(), /Peek|workspace callers/i)
  await click('Diagram')
  assert.equal(await panel.getByRole('button', { name: 'Dependencies' }).count(), 0)
  const accepted = await page.evaluate(async () => {
    const { relativeSource, validTarget } = await import('/src/context/peek.ts')
    const path = '/project/src/main.rs'
    return [
      ...['self::', 'self::main', 'self::fn', 'self::_', 'self::1', 'self::hé', 'self::a-b', 'self::r#mod',
        'self::a::b', 'self::helper.rs', 'super::helper', 'crate::helper', './helper', 'self::x\n']
        .filter(name => relativeSource(path, name)),
      ...['Main.rs', 'main.RS', 'notmain.rs', 'other.rs', 'lib.rs.bak']
        .filter(file => relativeSource(file, 'self::helper')),
      ...['src/Helper.rs', 'src/helper.RS', 'helper.rs', 'src/helper/mod.rs', '/src/helper.rs',
        'src/sub/../helper.rs', 'src\\helper.rs', 'src/helper.ts']
        .filter(file => validTarget(path, 'src/main.rs', 'self::helper', file)),
    ]
  })
  assert.deepEqual(accepted, [])
  assert.deepEqual(await requests(peekCommand), [])
  assert.deepEqual(await requests(resolve), [])
  assert.deepEqual(errors, [])
})

test('unsupported Rust declarations never expose Peek or Dependencies on a module root', async t => {
  const { page, primary, panel, button, key, click, requests, errors } = await inspect(t, 'lib.rs', '#[path = "other.rs"]\n' + source)
  for (const [index, declaration] of [
    '#[path = "other.rs"]\nmod helper;\nuse self::helper::run;',
    'mod helper;\nuse self::helper::original as run;',
    'mod helper;\nuse self::helper::*;',
    'mod helper;\nuse self::helper::nested::run;',
    'use external::run;',
  ].entries()) {
    if (index) {
      await primary.focus()
      await key('ControlOrMeta+a')
      await page.keyboard.insertText(declaration + '\nfn start() { run(); }')
      await primary.getByText('start', { exact: true }).click()
      await panel.getByRole('button', { name: /Show start/ }).waitFor()
    }
    assert.equal(await button.count(), 0, declaration)
    await click('Diagram')
    assert.equal(await panel.getByRole('button', { name: 'Dependencies' }).count(), 0, declaration)
    await click('Evidence')
  }
  assert.deepEqual(await requests(peekCommand), [])
  assert.deepEqual(await requests(resolve), [])
  assert.deepEqual(errors, [])
})
