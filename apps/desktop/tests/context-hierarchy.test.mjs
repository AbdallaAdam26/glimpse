import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import { initialLoad, start } from './fixture.mjs'
import { focused, sample } from './sampleFixture.mjs'
import { openReader } from './readerFixture.mjs'

async function priorRecovery(page) {
  await page.evaluate(() => {
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = (cmd, args) => cmd === 'load_recovery'
      ? Promise.resolve({ revision: 'prior', text: 'const prior = true', savedAt: 1700000000000 })
      : invoke(cmd, args)
  })
}

async function firstRowVisible(summary) {
  await summary.page().waitForFunction(el => {
    const frame = el.closest('section').getBoundingClientRect()
    const first = el.parentElement.querySelector('.source-link').getBoundingClientRect()
    return el.parentElement.open && el.getBoundingClientRect().top >= frame.top && first.bottom <= frame.bottom
  }, await summary.elementHandle())
}

for (const width of [1120, 320]) test('sample groups repeated outcomes and keeps each guard jump at ' + width, async t => {
  const { page, editor, active, key, panel, requests, errors } = await sample(t, width)
  await key('F8')
  const local = panel.getByRole('group', { name: 'Local parser evidence' })
  const summary = local.getByRole('button', { name: /^Block summary .*line 8$/ })
  const behavior = local.getByText('Behavior (5)', { exact: true })
  await summary.waitFor()
  assert.equal(await local.getByRole('button').count(), 1)
  assert.ok((await summary.boundingBox()).y - (await local.boundingBox()).y < 8)
  await behavior.press('Enter')
  await firstRowVisible(behavior)
  assert.ok(await focused(behavior))
  const guards = local.getByRole('button', { name: /^Behavior · Returns false if/ })
  assert.equal(await guards.count(), 3)
  assert.equal((await local.innerText()).match(/Returns false/g)?.length, 1)
  assert.match(await guards.nth(1).innerText(), /if session lacks the expiresAt property/)
  await key('Tab')
  await key('Tab')
  assert.ok(await focused(guards.first()))
  await key('Tab')
  const property = local.getByRole('button', { name: 'Behavior · Returns false if session lacks the expiresAt property. · line 9' })
  assert.ok(await focused(property))
  await local.locator('.explanation-evidence code').filter({ hasText: 'expiresAt' }).waitFor()
  assert.match(await active.innerText(), /function validateSession/)
  await key('Escape')
  assert.ok(await focused(property))
  await key('Enter')
  assert.match(await active.innerText(), /"expiresAt" in session/)
  assert.ok(await focused(editor))
  await key('Alt+ArrowLeft')
  assert.match(await active.innerText(), /function validateSession/)
  await page.setViewportSize({ width: 320, height: 540 })
  assert.ok(await panel.locator('section').evaluate(el => el.scrollWidth <= el.clientWidth))
  await panel.getByRole('button', { name: 'Next block' }).press('Enter')
  await local.getByRole('button', { name: /^Block summary .*JSON.parse.*line 17$/ }).waitFor()
  assert.doesNotMatch(await local.innerText(), /Returns false/)
  const parse = local.getByRole('button', { name: /^Behavior · Parses entry as JSON.*line 18$/ })
  await parse.click()
  assert.match(await active.innerText(), /return JSON.parse/)
  assert.deepEqual(await requests(), [])
  assert.deepEqual(errors, [])
})

test('a complete JSON summary covers its same-line behavior and leaves the fallback and raw evidence linked', async t => {
  const text = 'function parse(raw) {\n  try {\n    return JSON.parse(raw)\n  } catch {\n    return null\n  }\n}'
  const { page, key, active, errors } = await openReader(t, '/demo/json.ts', text)
  await key('F8')
  const local = page.getByRole('group', { name: 'Local parser evidence' })
  const summary = local.getByRole('button', { name: /^Block summary · Parses raw as JSON and returns null .*line 3$/ })
  await summary.waitFor()
  assert.equal((await local.innerText()).match(/Parses raw as JSON/g)?.length, 1)
  await summary.hover()
  await local.locator('.explanation-evidence code').filter({ hasText: 'JSON.parse' }).waitFor()
  await summary.click()
  assert.match(await active.innerText(), /return JSON.parse/)
  await local.getByText('Trade-offs').press('Space')
  await local.getByRole('button', { name: /^Trade-off .*line 5$/ }).press('Enter')
  assert.match(await active.innerText(), /return null/)
  await page.getByRole('list', { name: 'Source evidence' }).getByRole('button', { name: 'call JSON.parse, line 3' }).click()
  assert.match(await active.innerText(), /return JSON.parse/)
  assert.deepEqual(errors, [])
})

test('the focused guard keeps its entire outline above the recovery notice', async t => {
  const text = await readFile(new URL('../../../tests/fixtures/reader/session.ts', import.meta.url), 'utf8')
  const { page, key, editor, errors } = await start(t, text, 320, { defaultLevel: 3, fontSize: 14 },
    { mode: 'dark', dark: {}, light: {} })
  await priorRecovery(page)
  await key('Control+o')
  await editor.waitFor({ timeout: 15000 })
  await page.getByRole('button', { name: 'Dismiss', exact: true }).waitFor()
  await key('F8')
  const panel = page.getByRole('complementary', { name: 'Context' })
  await panel.getByRole('button', { name: 'Browse block summaries' }).press('Enter')
  const picker = page.getByRole('dialog', { name: 'Block summaries' })
  await picker.getByRole('combobox').fill('expiresAt')
  await picker.getByRole('option').first().waitFor()
  await key('Enter')
  await panel.getByText('Behavior (5)', { exact: true }).press('Space')
  for (let i = 0; i < 3; i++) await key('Tab')
  const guard = panel.getByRole('button', { name: /Behavior .*lacks the expiresAt property/ })
  assert.ok(await focused(guard))
  const visible = await guard.evaluate(el => {
    const style = getComputedStyle(el)
    const width = parseFloat(style.outlineWidth)
    const outer = width + parseFloat(style.outlineOffset)
    const rect = el.getBoundingClientRect()
    const frame = el.closest('section').getBoundingClientRect()
    return width > 0 && rect.top - outer >= frame.top && rect.bottom + outer <= frame.bottom
  })
  assert.ok(visible)
  await key('Escape')
  assert.ok(await focused(guard))
  await panel.getByRole('button', { name: 'Back', exact: true }).press('Enter')
  await panel.getByRole('button', { name: 'Show requireAuth at line 1' }).waitFor()
  assert.ok(await focused(editor))
  assert.deepEqual(errors, [])
})

test('explicit insight expansion reveals the first row without moving focus or an already visible group', async t => {
  const text = 'function decode(raw: string) {\n  if (!raw) return null\n  return JSON.parse(raw)\n}'
  const { page, editor, key, errors } = await start(t, text, 320, { defaultLevel: 4, fontSize: 14 })
  await priorRecovery(page)
  await key('Control+o')
  await editor.waitFor(initialLoad)
  await page.getByRole('button', { name: 'Dismiss', exact: true }).waitFor()
  await key('F8')
  const panel = page.locator('#context > section')
  const strength = panel.getByText('Strengths', { exact: true })
  const tradeoff = panel.getByText('Trade-offs', { exact: true })
  const outside = () => editor.evaluate(el => [window.scrollY, el.closest('.cm-scroller').scrollTop])
  const original = await outside()
  await strength.press('Enter')
  await firstRowVisible(strength)
  assert.ok(await focused(strength))
  await strength.press('Space')
  await tradeoff.click()
  await firstRowVisible(tradeoff)
  await tradeoff.click()
  await strength.evaluate(el => {
    const section = el.closest('section')
    section.scrollTop += el.getBoundingClientRect().top - section.getBoundingClientRect().top - 8
  })
  const scroll = () => panel.evaluate(el => el.scrollTop)
  const before = await scroll()
  assert.ok(before > 0)
  await strength.press('Enter')
  await firstRowVisible(strength)
  assert.equal(await scroll(), before)
  assert.deepEqual(await outside(), original)
  await key('Escape')
  assert.ok(await focused(editor))
  assert.deepEqual(errors, [])
})
