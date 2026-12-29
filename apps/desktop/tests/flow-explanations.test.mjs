import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const generic = 'Trace Yes or No. Select a node for details.'

async function openFlow(t, path, text) {
  const app = await openReader(t, path, text)
  const { page, key, click, editor } = app
  await editor.getByText('function', { exact: true }).first().click()
  await key('F8')
  await click('Diagram')
  await click('Flow')
  const flow = page.locator('.branch-flow')
  const guide = flow.locator(':scope > p')
  const details = flow.locator('.branch-details')
  const guards = flow.locator('.flow-condition .flow-node')
  await flow.waitFor()
  return { ...app, flow, guide, details, guards }
}

test('Atlas Flow reuses the local guide and each guard reason while keeping the keyboard route and source link', async t => {
  const text = await readFile(new URL('./fixtures/atlas-api/src/session.ts', import.meta.url), 'utf8')
  const { flow, guide, details, guards, key, active, editor, calls, errors } =
    await openFlow(t, '/atlas/src/session.ts', text)
  const summary = 'Returns false if any of three guards match and otherwise returns expiry > now.'
  assert.equal(await guide.innerText(), summary)
  const reasons = [
    'Returns false if session is falsy or its type is not object. No leads to the next condition on line 6.',
    'Returns false if session lacks the expiresAt property. No leads to the declaration on line 7.',
    'Returns false if expiry is not a number. No leads to the fallback on line 9.',
  ]
  for (const [i, line] of [5, 6, 8].entries()) {
    const guard = guards.nth(i)
    await guard.press('Enter')
    assert.equal(await details.locator('p').innerText(), reasons[i])
    assert.equal(await details.locator('code').textContent(), text.split('\n')[line - 1])
    assert.equal((await flow.innerText()).split(summary).length, 2)
    assert.ok(await flow.evaluate(el => el.scrollWidth <= el.clientWidth))
    await key('Escape')
    assert.ok(await guard.evaluate(el => el === document.activeElement))
  }
  await guards.nth(1).press('Space')
  await key('Tab')
  await key('Enter')
  assert.equal(await active.innerText(), text.split('\n')[5])
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('edited JavaScript drops stale reasons even when the function and guard lines stay the same', async t => {
  const text = [
    'function ready(item, n) {',
    '  if (!("count" in item)) return null',
    '  if (typeof n !== "number") return null',
    '  return n > 0',
    '}',
  ].join('\r\n')
  const { page, guide, guards, details, editor, key, status, errors } = await openFlow(t, '/demo/check.js', text)
  await guards.first().press('Enter')
  assert.match(await details.innerText(), /Returns null if item lacks the count property/)
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(text.replace('"count"', '"total"').replace('n > 0', 'n > 1'))
  await status('Unsaved')
  await guide.filter({ hasText: 'otherwise returns n > 1.' }).waitFor()
  assert.equal(await details.count(), 0)
  await guards.first().press('Enter')
  assert.match(await details.innerText(), /Returns null if item lacks the total property/)
  assert.doesNotMatch(await details.innerText(), /count/)
  await editor.focus()
  await key('ControlOrMeta+z')
  await status('Saved')
  await guide.filter({ hasText: 'otherwise returns n > 0.' }).waitFor()
  await guards.first().press('Enter')
  assert.match(await details.innerText(), /Returns null if item lacks the count property/)
  assert.deepEqual(errors, [])
})

test('shared lines, shortened excerpts and unrelated call behavior keep generic route details', async t => {
  const text = [
    'function shared(item, n) {',
    '  if (!("count" in item)) return false; if (typeof n !== "number") return false',
    '  return n > 0',
    '}',
    'function clipped(item) {',
    '  if (!item) return false // ' + 'x'.repeat(170),
    '  return true',
    '}',
    'function parse(item) {',
    '  if (item.ok()) return JSON.parse(item.data)',
    '  return null',
    '}',
  ].join('\n')
  const { page, guide, guards, details, click, editor, errors } = await openFlow(t, '/demo/check.js', text)
  for (const [i, name] of ['shared', 'clipped', 'parse'].entries()) {
    if (i) {
      await editor.getByText(name, { exact: true }).first().click()
      if (name === 'parse') await click('Flow')
    }
    await page.getByRole('region', { name: 'Branch flow for ' + name }).waitFor()
    assert.equal(await guide.innerText(), generic)
    for (const guard of await guards.all()) {
      await guard.press('Enter')
      assert.match(await details.locator('p').innerText(), /^Yes takes the exit on line \d+\. No leads/)
    }
  }
  assert.deepEqual(errors, [])
})
