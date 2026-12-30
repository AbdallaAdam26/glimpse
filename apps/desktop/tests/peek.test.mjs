import assert from 'node:assert/strict'
import test from 'node:test'
import { initialLoad, start } from './fixture.mjs'

const source = [
  "import render, { format as show } from '../lib/view'",
  "import { log } from 'logger'",
  'function run() {',
  '  log(show(render()))',
  '}',
  'function other() { return render() }',
].join('\n')
const moduleText = [
  'const hidden = 0',
  'export function format(value: string) {',
  '  return "<b>" + value',
  '}',
  'export default function draw() { return 42 }',
].join('\r\n')

async function open(t, width = 980) {
  const app = await start(t, source, width, { defaultLevel: 4, fontSize: 14 })
  const { page, editor, key, click, calls } = app
  await page.evaluate(text => {
    window.next.path = '/project/src/index.ts'
    window.root = { name: 'project', id: 'one' }
    window.target = { relativePath: 'lib/view.ts', text }
    window.releases = []
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'load_workspace_level') return invoke(cmd, args)
      if (!cmd.includes('workspace')) return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'open_workspace') return window.root
      if (cmd === 'list_workspace') return {
        entries: [{ name: 'index.ts', relativePath: 'src/index.ts', directory: false }], truncated: false,
      }
      if (cmd === 'open_workspace_file') return window.next
      if (cmd !== 'peek_workspace_import') throw Error(cmd)
      if (window.delayPeek) return new Promise(resolve => window.releases.push(() => resolve(window.target)))
      if (window.missing) throw 'Unavailable'
      return window.target
    }
  }, moduleText)
  const panel = page.locator('#context')
  const peek = name => panel.getByRole('button', { name: 'Peek ' + name, exact: true })
  const requests = async () => (await calls()).filter(([cmd]) => cmd.startsWith('peek'))
  async function inspect(options) {
    await editor.waitFor(options)
    await editor.getByText('run', { exact: true }).click()
    await key('F8')
    await panel.getByRole('button', { name: /Show run/ }).waitFor()
  }
  await key('Control+Shift+o')
  await click('index.ts, file')
  await inspect(initialLoad)
  await peek('show').waitFor()
  return { ...app, peek, panel, requests, inspect }
}

test('Peek resolves named aliases and default exports only on activation, preserving edits, folds and undo', async t => {
  const { page, panel, peek, requests, click, editor, key, status, errors } = await open(t)
  assert.equal(await panel.getByRole('button', { name: /^Peek / }).count(), 2)
  assert.equal(await panel.getByRole('button', { name: /^import import/ }).count(), 0)
  await editor.focus()
  await key('Home')
  await page.keyboard.type(' ')
  await status('Unsaved')
  await click('Summary')
  await key('Escape')
  const folded = await editor.innerText()
  assert.doesNotMatch(folded, /log\(show/)
  await peek('show').focus()
  assert.deepEqual(await requests(), [])
  await key('Enter')
  const lines = panel.locator('.peek-line')
  await lines.first().waitFor()
  assert.deepEqual(await requests(), [['peek_workspace_import', {
    id: 'one', fromPath: '/project/src/index.ts', specifier: '../lib/view',
  }]])
  assert.deepEqual(await lines.locator('small').allTextContents(), ['2', '3', '4'])
  assert.deepEqual(await lines.locator('code').allTextContents(), moduleText.split('\r\n').slice(1, 4))
  assert.equal(await panel.locator('b,[contenteditable]').count(), 0)
  assert.ok(await peek('show').evaluate(node => node === document.activeElement))
  await peek('render').click()
  assert.ok(await peek('render').evaluate(node => node === document.activeElement))
  await panel.getByText(/export default function draw/).waitFor()
  assert.equal(await lines.count(), 1)
  assert.equal(await lines.locator('small').innerText(), '5')
  assert.equal(await editor.innerText(), folded)
  await status('Unsaved')
  await key('Escape')
  assert.ok(await editor.evaluate(node => node === document.activeElement))
  await click('Source')
  await click('Undo')
  await status('Saved')
  assert.equal(await editor.innerText(), source)
  assert.deepEqual(errors, [])
})

test('Peek is revoked after a root replacement or direct open, including the same absolute path', async t => {
  const { page, peek, panel, click, inspect, key, requests, errors } = await open(t)
  async function choose(root) {
    await page.evaluate(value => { window.root = value }, root)
    await click('Folder')
    await click('Change folder…')
    await key('Escape')
  }
  await choose(null)
  await peek('show').click()
  await panel.getByText('lib/view.ts').waitFor()
  await choose({ name: 'second', id: 'two' })
  assert.equal(await panel.locator('.import-peek').count(), 0)
  await click('Folder')
  await click('index.ts, file')
  await inspect()
  await peek('render').click()
  await panel.getByText('lib/view.ts').waitFor()
  assert.equal((await requests()).at(-1)[1].id, 'two')
  await key('Control+o')
  await inspect()
  assert.equal(await panel.locator('.import-peek').count(), 0)
  assert.equal((await requests()).length, 2)
  assert.deepEqual(errors, [])
})

test('late reads cannot replace a newer peek or survive dismissal, caret changes, edits or closing', async t => {
  const { page, peek, panel, editor, key, click, requests, errors } = await open(t)
  async function pending() {
    await page.evaluate(() => { window.delayPeek = true })
    await peek('show').click()
    await panel.getByText('Reading definition…').waitFor()
    await page.evaluate(() => { window.delayPeek = false })
  }
  async function release() {
    await page.evaluate(() => window.releases.shift()())
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    assert.doesNotMatch(await panel.innerText(), /export function format|Reading definition/)
  }
  await pending()
  await peek('render').click()
  await panel.getByText(/export default function draw/).waitFor()
  await release()
  await panel.getByText(/export default function draw/).waitFor()
  await pending()
  await peek('show').click()
  await release()
  await pending()
  await editor.getByText('other', { exact: true }).click()
  await panel.getByRole('button', { name: /Show other/ }).waitFor()
  await release()
  await editor.getByText('run', { exact: true }).click()
  await pending()
  await editor.focus()
  await key('Home')
  await page.keyboard.type('   ')
  await peek('show').waitFor()
  await release()
  assert.ok(await editor.evaluate(node => document.activeElement === node))
  await pending()
  await click('Close context')
  await key('F8')
  await peek('show').waitFor()
  await release()
  assert.equal((await requests()).length, 6)
  assert.deepEqual(errors, [])
})

test('unavailable modules and unresolved exports never expose unrelated source', async t => {
  const { page, peek, panel, editor, errors } = await open(t)
  await page.evaluate(() => { window.missing = true })
  await peek('show').click()
  await panel.getByText(/Couldn’t read/).waitFor()
  await page.evaluate(() => {
    window.missing = false
    window.target.text = 'export function unrelated() {}'
  })
  await peek('show').click()
  await peek('show').click()
  await panel.getByText(/No matching definition/).waitFor()
  assert.match(await panel.innerText(), /lib\/view.ts/)
  assert.doesNotMatch(await panel.innerText(), /unrelated/)
  assert.equal(await editor.innerText(), source)
  assert.deepEqual(errors, [])
})

test('narrow Peek wraps code and paths, numbers the excerpt and discloses both limits', async t => {
  const { page, panel, peek, editor, errors } = await open(t, 360)
  await page.evaluate(() => {
    window.target.relativePath = 'lib/' + 'view'.repeat(30) + '.ts'
    window.target.text = [
      'export function format() {',
      '  const label = "' + 'w'.repeat(300) + '"',
      ...Array(25).fill('  log(label)'),
      '  return label',
      '}',
    ].join('\n')
  })
  await peek('show').click()
  await panel.getByText(/5 lines omitted/).waitFor()
  assert.match(await panel.innerText(), /Long lines shortened/)
  const section = await panel.locator('section').boundingBox()
  const result = await panel.locator('.peek').boundingBox()
  assert.ok(result.y >= section.y && result.y + 60 <= section.y + section.height)
  assert.equal(await panel.locator('.peek-line').count(), 24)
  assert.equal(await panel.locator('.peek-line small').last().innerText(), '24')
  assert.equal(await panel.locator('section').evaluate(node => node.scrollWidth <= node.clientWidth), true)
  assert.ok((await editor.boundingBox()).width >= 230)
  assert.deepEqual(errors, [])
})
