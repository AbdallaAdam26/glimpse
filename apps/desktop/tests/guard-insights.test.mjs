import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { start } from './fixture.mjs'
import { openReader } from './readerFixture.mjs'

const fixture = new URL('../../../tests/fixtures/reader/session.ts', import.meta.url)

test('validateSession guard links reveal folded checks and track the expiry boundary through undo', async t => {
  const text = await readFile(fixture, 'utf8')
  const lines = text.split(/\r?\n/)
  const { page, editor, active, command, key, click, calls, status, errors } = await openReader(t, '/demo/session.ts', text)
  const declaration = editor.getByText('validateSession', { exact: true }).last()
  await declaration.click()
  await command('Summary')
  await key('Escape')
  await key('F8')
  const insights = page.getByRole('group', { name: 'Source insights' })
  const behavior = insights.getByRole('button', { name: /^Behavior ·/ })
  const labelsFor = operator => [
    'Behavior · Returns false if session is falsy or its type is not object. · line 8',
    'Behavior · Returns false if session lacks the expiresAt property. · line 9',
    'Behavior · Returns false if expiry is not a number. · line 11',
    'Behavior · Returns expiry ' + operator + ' now. · line 12',
  ]

  const summaryFor = operator => 'Returns true only if session has a numeric expiresAt and expiry ' + operator + ' now.'

  async function checkInsights(operator) {
    const summary = summaryFor(operator)
    await insights.getByRole('button', {
      name: 'Block summary · ' + summary + ' · line 8',
      exact: true,
    }).waitFor()
    const disclosure = insights.getByText('Behavior (5)', { exact: true })
    await disclosure.waitFor()
    assert.equal(await behavior.count(), 0)
    await disclosure.press('Space')
    assert.ok(await disclosure.evaluate(node => node === document.activeElement))
    const labels = await behavior.evaluateAll(rows => rows.map(row => row.getAttribute('aria-label')))
    assert.deepEqual(labels, ['Behavior · Calls readCache. · line 7', ...labelsFor(operator)])
  }

  async function checkFlow(operator) {
    await click('Diagram')
    await click('Flow')
    const flow = page.getByRole('region', { name: 'Branch flow for validateSession' })
    await flow.getByRole('button', { name: 'return expiry ' + operator + ' now, line 12' }).waitFor()
    await click('Evidence')
  }

  await checkInsights('>')
  for (const [index, line] of [8, 9, 11, 12].entries()) {
    if (index) {
      await declaration.click()
      await command('Toggle fold')
    }
    assert.ok(!(await editor.innerText()).includes(lines[line - 1].trim()))
    await insights.getByRole('button', { name: labelsFor('>')[index], exact: true }).press('Enter')
    assert.equal(await active.textContent(), lines[line - 1])
    assert.ok(await editor.evaluate(el => el === document.activeElement))
  }

  await key('End')
  for (let i = 0; i < 4; i++) await key('ArrowLeft')
  await key('=')
  await status('Unsaved')
  assert.equal(await active.textContent(), '  return expiry >= now')
  await checkInsights('>=')
  assert.doesNotMatch(await insights.innerText(), /expiry > now/)
  const toggle = page.getByRole('button', { name: 'Since last save' })
  const comparison = page.getByRole('region', { name: 'Since last save' })
  await toggle.press('Space')
  await comparison.getByRole('button', { name: 'Added return expiry >= now, current line 12' }).waitFor()
  await comparison.getByRole('list', { name: 'Removed · Saved' }).getByText('return expiry > now').waitFor()
  await comparison.getByText(summaryFor('>'), { exact: true }).waitFor()
  const current = comparison.getByRole('button', { name: 'Current summary · ' + summaryFor('>=') + ' · line 8' })
  await current.press('Enter')
  assert.equal(await active.textContent(), lines[7])
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  await checkFlow('>=')
  await editor.focus()
  await key('ControlOrMeta+z')
  await status('Saved')
  await toggle.waitFor({ state: 'detached' })
  await checkInsights('>')
  await checkFlow('>')
  await page.setViewportSize({ width: 1280, height: 900 })
  await click('Source')
  assert.deepEqual(await editor.locator('.cm-line').allTextContents(), lines)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('a JavaScript guard uses the actual identifier and return literal and drops stale reasoning after an edit', async t => {
  const text = [
    'function check(record, other) {',
    '  if (!record || typeof record !== "object") return null',
    '  if (!("count" in record)) return null',
    '  const count = record.count',
    '  if (typeof count !== "number") return null',
    '  return count > 0',
    '}',
  ].join('\n')
  const { page, editor, key, active, status, calls, errors } = await openReader(t, '/demo/check.js', text)
  await key('F8')
  const insights = page.getByRole('group', { name: 'Source insights' })
  const guard = insights.getByRole('button', {
    name: 'Behavior · Returns null if record is falsy or its type is not object. · line 2', exact: true,
  })
  const disclosure = insights.getByText('Behavior (4)', { exact: true })
  await disclosure.waitFor()
  assert.equal(await guard.count(), 0)
  await disclosure.click()
  await guard.press('Enter')
  assert.equal(await active.textContent(), text.split('\n')[1])
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(text.replace('typeof record', 'typeof other'))
  await status('Unsaved')
  await guard.waitFor({ state: 'hidden' })
  const revised = insights.getByText('Behavior (3)', { exact: true })
  await revised.press('Enter')
  await insights.getByRole('button', { name: 'Behavior · Returns count > 0. · line 6' }).waitFor()
  assert.doesNotMatch(await insights.innerText(), /falsy or/)
  assert.equal(await insights.locator('summary').filter({ hasText: 'Behavior' }).count(), 1)
  assert.equal(await insights.getByRole('button', { name: /^Behavior ·/ }).count(), 3)
  await editor.focus()
  await key('ControlOrMeta+z')
  await status('Saved')
  await disclosure.waitFor()
  assert.equal(await guard.count(), 0)
  await disclosure.press('Enter')
  await guard.waitFor()
  assert.equal(await editor.innerText(), text)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('Inline and F8 use the JavaScript property and alias only while they agree', async t => {
  const text = [
    'function qualifies(store, key, minimum) {',
    '  const record = lookup(store, key)',
    '  if (!record || typeof record !== "object") return false',
    '  if (!("score" in record)) return false',
    '  const points = record.score',
    '  if (typeof points !== "number") return false',
    '  return points > minimum',
    '}',
  ].join('\n')
  const { page, editor, key, click, status, calls, errors } = await start(t, text, 980,
    { defaultLevel: 2, fontSize: 14, summaryPlacement: 'inline' })
  await page.evaluate(() => { window.next.path = '/demo/qualifies.js' })
  await key('Control+o')
  const widget = editor.locator('.glimpse-inline-summary')
  const summary = 'Returns true only if record has a numeric score and points > minimum.'
  assert.equal(await widget.innerText(), summary)
  assert.doesNotMatch(await editor.innerText(), /typeof record/)
  await widget.press('Enter')
  await page.getByRole('button', { name: 'Block summary · ' + summary + ' · line 3', exact: true }).press('Enter')
  assert.equal(await editor.locator('.cm-activeLine').textContent(), text.split('\n')[2])
  await click('Close context')
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(text.replace('record.score', 'record.other'))
  await status('Unsaved')
  await widget.filter({ hasText: 'Returns false if any of three guards match and otherwise returns points > minimum.' }).waitFor()
  await key('ControlOrMeta+z')
  await status('Saved')
  await widget.filter({ hasText: summary }).waitFor()
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})
