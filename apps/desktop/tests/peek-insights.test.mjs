import assert from 'node:assert/strict'
import test from 'node:test'
import { link, openReferenceWorkspace, source } from './referenceFixture.mjs'
import { store } from './profileFixture.mjs'

const command = 'peek_workspace_import'
const declaration = [
  '// library', 'export function helper(value: string) {', '  if (!value) return null',
  '  return JSON.parse(value)', '}', 'export function other() { return 83 }',
].join('\r\n')
const target = { relativePath: 'lib.ts', text: declaration }
const group = peek => peek.getByRole('group', { name: 'Imported function', exact: true })
const focused = element => element.evaluate(el => el === document.activeElement)

async function evidence(t) {
  const app = await openReferenceWorkspace(t, 1100, 'api.ts', source, target)
  const { primary, key, page } = app
  await primary.getByText('run', { exact: true }).click()
  await key('F8')
  const show = page.getByRole('button', { name: 'Peek work' })
  await show.waitFor()
  return { ...app, show }
}

test('Evidence explains the imported function once and highlights its rows without navigating the caller', async t => {
  const { page, primary, key, show, peek, requests, status, errors } = await evidence(t)
  const caller = primary.locator('.cm-activeLine')
  await primary.focus()
  await key('Home')
  await key('Space')
  await status('Unsaved')
  await show.press('Enter')
  const info = group(peek)
  const summary = info.getByRole('button', { name: /Imported summary.*JSON.parse.*line 3/ })
  await summary.waitFor()
  assert.ok(await focused(show))
  assert.equal(await info.getByRole('button').count(), 1)
  assert.doesNotMatch(await info.innerText(), /83|work|Parses value/)
  await summary.press('Enter')
  assert.match(await peek.locator('.peek-line:focus').innerText(), /if \(!value\)/)
  await info.getByText('Strengths', { exact: true }).press('Enter')
  await info.getByRole('button', { name: /early return skips/ }).click()
  assert.match(await peek.locator('.peek-line:focus').innerText(), /if \(!value\)/)
  await info.getByText('Trade-offs', { exact: true }).press('Space')
  await info.getByRole('button', { name: /SyntaxError/ }).press('Enter')
  assert.match(await peek.locator('.peek-line:focus').innerText(), /return JSON.parse/)
  assert.match(await caller.innerText(), /function run/)
  assert.equal((await requests(command)).length, 1)
  await key('Escape')
  assert.ok(await focused(primary))
  await key('Shift+ArrowRight')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'e')
  await status('Unsaved')
  assert.deepEqual(errors, [])
})

test('toggling and applying profiles reuse the verified snapshot and omit the enabled default', async t => {
  const { page, show, peek, click, requests, errors } = await evidence(t)
  const legacy = { defaultLevel: 4, fontSize: 14 }
  const profile = { name: 'Source', settings: { ...legacy, peekInsights: false } }
  const log = await store(page, [])
  const saved = () => page.evaluate(() => window.preferences.at(-1)[1].settings)
  await show.click()
  await group(peek).waitFor()
  await page.evaluate(() => { window.definition.text = 'export function helper() { return 83 }' })
  await click('Reading')
  const control = page.getByLabel('Peek insights')
  await control.uncheck()
  assert.deepEqual(await saved(), profile.settings)
  assert.equal(await peek.locator('.peek-insights').count(), 0)
  assert.equal(await peek.locator('.peek-line').count(), 4)
  await click('Profiles')
  await page.getByLabel('New profile name').fill(profile.name)
  await click('Save current')
  await page.getByText(/Peek insights · Off/).waitFor()
  assert.deepEqual((await log()).at(-1), ['save_reader_profiles', { revision: '0', profiles: [profile] }])
  await click('Back')
  await control.check()
  assert.deepEqual(await saved(), legacy)
  await click('Done')
  await group(peek).getByText(/Returns null/).waitFor()
  await click('Reading')
  await click('Profiles')
  await click('Apply')
  assert.deepEqual(await saved(), profile.settings)
  assert.equal(await control.isChecked(), false)
  await click('Reset')
  assert.ok(await control.isChecked())
  assert.deepEqual(await saved(), { defaultLevel: 3, fontSize: 14 })
  await click('Done')
  await group(peek).getByText(/Returns null/).waitFor()
  assert.equal((await requests(command)).length, 1)
  assert.ok(await page.evaluate(async settings => {
    const { readSettings } = await import('/src/readerSettings.ts')
    return [true, 'false', 0, null, [], {}].every(peekInsights => !readSettings({ ...settings, peekInsights }))
  }, legacy))
  assert.deepEqual(errors, [])
})

test('clipped evidence never links to missing or shortened rows and unsupported exports retain Peek', async t => {
  const { page, show, peek, requests, errors } = await evidence(t)
  for (const padding of ['\n'.repeat(24), ' '.repeat(245)]) {
    await page.evaluate(pad => { window.definition.text = 'export function helper() {\n' + pad + 'return 73\n}' }, padding)
    await show.click()
    await peek.getByText(/insights omitted/).waitFor()
    assert.equal(await group(peek).getByRole('button').count(), 0)
    assert.doesNotMatch(await peek.innerText(), /Returns 73/)
    await show.click()
  }
  await page.evaluate(() => { window.definition.text = 'export const helper = 42' })
  await show.click()
  await link(peek).waitFor()
  assert.equal(await peek.locator('code').innerText(), 'export const helper = 42')
  assert.equal(await group(peek).count(), 0)
  assert.equal((await requests(command)).length, 3)
  assert.deepEqual(errors, [])
})

for (const [file, caller, name, relativePath, text, sentence, line] of [
  ['pkg/app.py', 'from .lib import helper as work\ndef start():\n    return work()', 'helper as work', 'pkg/lib.py',
    'def helper(x):\n    if x is None: return None\n    return fetch(x)', /Returns None when x is None/, 2],
  ['src/main.rs', 'mod helper;\nuse self::helper::run;\nfn start() { run(); }', 'run', 'src/helper.rs',
    'fn other() {}\rpub fn run() -> Option<u8> {\n let x = fetch()?;\r\n Some(x)\n}', /Uses \? after fetch/, 3],
]) {
  test(file + ' Dependencies uses the same local explanation in a narrow pane and drops it after edits', async t => {
    const { primary, page, key, click, peek, requests, errors } =
      await openReferenceWorkspace(t, 360, file, caller, { relativePath, text })
    await page.evaluate(path => { window.batch = [path] }, relativePath)
    await primary.getByText('start', { exact: true }).click()
    await key('F8')
    await click('Diagram')
    await click('Dependencies')
    const map = page.getByRole('region', { name: /Dependencies for/ })
    await map.getByRole('button', { name: new RegExp(name) }).click()
    assert.deepEqual(await requests(command), [])
    await click('Peek')
    const claim = group(peek).getByRole('button', { name: sentence })
    await claim.focus()
    assert.equal(await map.locator('.peek-line[data-evidence] small').innerText(), String(line))
    assert.ok(await focused(claim))
    assert.equal(await primary.locator('.cm-evidenceLine').count(), 0)
    await key('Enter')
    assert.equal(await peek.locator('.peek-line[data-evidence]').count(), 0)
    assert.equal(await peek.locator('.peek-line:focus small').innerText(), String(line))
    assert.ok(await map.evaluate(el => el.scrollWidth <= el.clientWidth))
    assert.equal(await primary.innerText(), caller)
    await primary.focus()
    await key('Home')
    await key('Space')
    await peek.waitFor({ state: 'detached' })
    assert.equal((await requests(command)).length, 1)
    assert.equal((await requests('resolve_workspace_imports')).length, 1)
    assert.deepEqual(errors, [])
  })
}

test('an exception in the optional analyzer leaves the excerpt and reference action intact', async t => {
  const { page, show, peek, requests, errors } = await evidence(t)
  await page.route('**/editor/importInsights.ts*', route => route.fulfill({
    contentType: 'text/javascript',
    body: 'export function importInsights() { window.analysisFailed = true; throw Error("Unavailable") }',
  }))
  await show.click()
  await page.waitForFunction(() => window.analysisFailed)
  assert.equal(await peek.locator('.peek-line').count(), 4)
  assert.ok(await link(peek).isVisible())
  assert.equal(await group(peek).count(), 0)
  assert.equal((await requests(command)).length, 1)
  assert.deepEqual(errors, [])
})

test('a canceled read cannot replace a newer partial explanation or its evidence', async t => {
  const { page, show, peek, requests, errors } = await evidence(t)
  await page.evaluate(cmd => { window.delay = cmd }, command)
  await show.click()
  await page.waitForFunction(() => !!window.release)
  await show.click()
  await page.evaluate(() => {
    window.delay = null
    window.definition.text = '/**' + 'a'.repeat(801) + '*/\nexport function helper(raw) { return JSON.parse(raw) }'
  })
  await show.click()
  const info = group(peek)
  await info.getByText('Partial insights').waitFor()
  await page.evaluate(() => {
    window.definition.text = 'export function helper() { return 42 }'
    window.release()
  })
  await info.getByRole('button', { name: /Parses raw as JSON/ }).press('Enter')
  assert.equal(await peek.locator('.peek-line:focus small').innerText(), '2')
  assert.doesNotMatch(await peek.textContent(), /42/)
  assert.equal((await requests(command)).length, 2)
  assert.deepEqual(errors, [])
})

test('imported Behavior keeps the caller selection at narrow widths and closes on replacement', async t => {
  const { page, primary, key, show, peek, requests, errors } = await evidence(t)
  await page.setViewportSize({ width: 320, height: 520 })
  await primary.focus()
  await key('Home')
  await key('Shift+ArrowRight')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'e')
  await show.press('Enter')
  const info = group(peek)
  const toggle = info.getByText('Behavior', { exact: true })
  const rows = info.getByRole('button', { name: /^Imported Behavior/ })
  await toggle.press('Enter')
  assert.equal(await rows.count(), 1)
  assert.match(await rows.first().innerText(), /Parses value as JSON/)
  assert.ok(await peek.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await key('Tab')
  assert.ok(await focused(rows.first()))
  assert.equal(await peek.locator('.peek-line[data-evidence] small').innerText(), '4')
  await key('Enter')
  assert.equal(await peek.locator('.peek-line:focus small').innerText(), '4')
  assert.equal((await requests(command)).length, 1)
  await show.press('Enter')
  await page.evaluate(() => { window.definition.text = window.definition.text.replaceAll('value', 'input') })
  await show.press('Enter')
  await toggle.waitFor()
  assert.equal(await rows.count(), 0)
  assert.equal(await peek.locator('.peek-line[data-evidence]').count(), 0)
  await toggle.press('Space')
  assert.match(await rows.first().innerText(), /Parses input as JSON/)
  assert.doesNotMatch(await info.textContent(), /Calls JSON[.]parse/)
  await key('Escape')
  assert.ok(await focused(primary))
  assert.equal(await page.evaluate(() => getSelection().toString()), 'e')
  assert.equal((await requests(command)).length, 2)
  assert.deepEqual(errors, [])
})

test('summary duplicates and clipped behavior leave no empty disclosure', async t => {
  const { page, show, peek, requests, errors } = await evidence(t)
  const info = group(peek)
  for (const padding of ['', ' '.repeat(245), '\n'.repeat(24)]) {
    const result = padding ? padding + 'return JSON.parse("1")' : 'return decode(value)'
    const text = ['export function helper(value) {', '  if (!value) return null', result, '}'].join('\n')
    await page.evaluate(value => { window.definition.text = value }, text)
    await show.press('Enter')
    await info.getByRole('button', { name: /Imported summary .*Returns null/ }).waitFor()
    assert.equal(await info.getByText('Behavior', { exact: true }).count(), 0)
    assert.equal(await info.getByText(/insights omitted/).count(), padding ? 1 : 0)
    assert.doesNotMatch(await info.textContent(), /Calls JSON[.]parse/)
    await show.press('Enter')
  }
  assert.equal((await requests(command)).length, 3)
  assert.deepEqual(errors, [])
})

test('Peek previews local excerpt lines without moving focus, scrolling or marking the caller', async t => {
  const { page, primary, key, show, peek, calls, errors } = await evidence(t)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await show.press('Enter')
  const info = group(peek)
  const summary = info.getByRole('button', { name: /^Imported summary/ })
  const strengths = info.getByText('Strengths', { exact: true })
  const risks = info.getByText('Trade-offs', { exact: true })
  const risk = info.getByRole('button', { name: /SyntaxError/ })
  const marked = peek.locator('.peek-line[data-evidence]')
  const clear = () => marked.waitFor({ state: 'detached' })
  const positions = () => page.locator('#context section, .cm-scroller').evaluateAll(nodes =>
    nodes.map(node => [node.scrollTop, node.scrollLeft, node.scrollWidth, node.scrollHeight]))
  await summary.waitFor()
  const before = await calls()
  await summary.dispatchEvent('pointermove', { pointerType: 'touch' })
  assert.equal(await marked.count(), 0)
  await summary.hover()
  assert.equal(await marked.locator('small').textContent(), '3')
  assert.ok(await focused(show))
  await page.mouse.move(0, 0)
  await clear()
  await strengths.press('Enter')
  await key('Tab')
  assert.ok(await focused(info.getByRole('button', { name: /early return skips/ })))
  assert.match(await marked.innerText(), /if \(!value\)/)
  await key('Tab')
  await clear()
  assert.ok(await focused(risks))
  await key('Space')
  await risk.hover()
  assert.equal(await marked.locator('code').textContent(), '  return JSON.parse(value)')
  assert.ok(await focused(risks))
  assert.equal(await primary.locator('.cm-evidenceLine').count(), 0)
  await key('Space')
  await clear()
  await page.mouse.move(0, 0)
  await key('Space')
  await risk.waitFor()
  const scroll = await positions()
  await risk.evaluate(button => button.focus({ preventScroll: true }))
  assert.equal(await marked.locator('small').textContent(), '4')
  assert.ok(await focused(risk))
  assert.deepEqual(await positions(), scroll)
  assert.ok(await marked.evaluate(node => getComputedStyle(node).backgroundColor !== getComputedStyle(node.previousElementSibling).backgroundColor))
  assert.equal(await primary.locator('.cm-evidenceLine').count(), 0)
  assert.match(await primary.locator('.cm-activeLine').innerText(), /function run/)
  await key('Escape')
  await peek.waitFor({ state: 'detached' })
  assert.ok(await focused(primary))
  assert.deepEqual(await calls(), before)
  assert.deepEqual(errors, [])
})

test('late insights leave the visible definition and its file actions in place', async t => {
  const { page, show, peek, errors } = await evidence(t)
  let release
  const gate = new Promise(resolve => { release = resolve })
  await page.route('**/editor/importInsights.ts*', async route => {
    await gate
    await route.continue()
  })
  const first = peek.locator('.peek-line').first()
  const open = peek.getByRole('button', { name: 'Open file · lib.ts' })
  const positions = async () => [await first.boundingBox(), await open.boundingBox()]
  let before
  try {
    await show.click()
    await first.waitFor()
    await open.waitFor()
    assert.equal(await group(peek).count(), 0)
    before = await positions()
  } finally {
    release()
  }
  await group(peek).waitFor()
  assert.deepEqual(await positions(), before)
  assert.deepEqual(errors, [])
})
