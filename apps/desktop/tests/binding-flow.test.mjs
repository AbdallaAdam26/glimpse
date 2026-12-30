import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const fixture = new URL('../../../tests/fixtures/reader/session.ts', import.meta.url)

test('validateSession traces through readCache and expiry before the final comparison', async t => {
  const text = await readFile(fixture, 'utf8')
  const lines = text.split(/\r?\n/)
  const { page, key, editor, command, click, active, calls, errors } = await openReader(t, '/demo/session.ts', text)
  await editor.getByText('validateSession', { exact: true }).last().click()
  await command('Summary')
  await key('Escape')
  await key('F8')
  await click('Diagram')
  await page.getByRole('region', { name: 'Direct relationships for validateSession' }).waitFor()
  await click('Flow')
  const flow = page.getByRole('region', { name: 'Branch flow for validateSession' })
  const details = flow.locator('.branch-details')
  const selected = flow.locator('[data-current=true] .flow-node span')
  const routes = () => flow.locator('[aria-pressed=true]').allTextContents()
  await flow.waitFor()
  assert.deepEqual(await flow.locator('.flow-node span').allTextContents(), [
    'const session = readCache(cache, key)',
    'if (!session || typeof session !== "object")', 'return false',
    'if (!("expiresAt" in session))', 'return false',
    'const expiry = session.expiresAt',
    'if (typeof expiry !== "number")', 'return false',
    'return expiry > now',
  ])
  await page.setViewportSize({ width: 320, height: 480 })
  assert.ok(await flow.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  const first = flow.getByRole('button', { name: 'const session = readCache(cache, key), line 7' })
  await first.press('Enter')
  assert.equal(await details.locator('code').textContent(), lines[6])
  await key('Escape')
  assert.ok(await first.evaluate(el => el === document.activeElement))
  await key('ArrowDown')
  await key('Enter')
  assert.match(await details.innerText(), /next condition on line 9/)
  await key('Escape')
  const second = flow.getByRole('button', { name: 'if (!("expiresAt" in session)), line 9' })
  await second.press('Enter')
  assert.match(await details.innerText(), /No leads to the declaration on line 10/)
  await key('Escape')
  await key('ArrowDown')
  const no = flow.getByRole('button', { name: 'No · !("expiresAt" in session), to line 10' })
  assert.equal(await no.evaluate(el => document.activeElement === el &&
    document.getElementById(el.getAttribute('aria-describedby')).getAttribute('aria-label')), 'const expiry = session.expiresAt, line 10')
  await key('Space')
  assert.deepEqual(await routes(), ['No', 'No'])
  assert.equal(await selected.innerText(), 'const expiry = session.expiresAt')
  await key('ArrowRight')
  await key('Enter')
  assert.deepEqual(await routes(), ['No', 'Yes'])
  assert.equal(await selected.innerText(), 'return false')
  await click('No · typeof expiry !== "number", to line 12')
  assert.deepEqual(await routes(), ['No', 'No', 'No'])
  assert.equal(await selected.innerText(), 'return expiry > now')
  assert.doesNotMatch(await editor.innerText(), /session\.expiresAt/)
  for (const line of [10, 7, 12]) {
    await flow.getByRole('button', { name: lines[line - 1].trim() + ', line ' + line }).press('Enter')
    assert.equal(await details.locator('code').textContent(), lines[line - 1])
    await key('Tab')
    await key('Enter')
    assert.equal(await active.innerText(), lines[line - 1])
    assert.ok(await editor.evaluate(el => el === document.activeElement))
  }
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('readCache traces the missing-entry guard to JSON.parse and links its parsing risk', async t => {
  const text = await readFile(fixture, 'utf8')
  const { page, key, editor, command, click, active, calls, errors } = await openReader(t, '/demo/session.ts', text)
  await editor.getByText('readCache', { exact: true }).last().click()
  await command('Summary')
  await key('Escape')
  await key('F8')
  const statement = '  return JSON.parse(entry)'
  assert.doesNotMatch(await editor.innerText(), /JSON[.]parse/)
  const insights = page.getByRole('group', { name: 'Source insights' })
  await insights.locator('summary').filter({ hasText: 'Trade-offs' }).press('Space')
  const warning = insights.getByRole('button', { name: /Trade-off .*Malformed input can make JSON[.]parse throw a SyntaxError.*line 18/ })
  await warning.press('Enter')
  assert.equal(await active.innerText(), statement)
  assert.ok(await editor.evaluate(el => el === document.activeElement))

  await editor.getByText('readCache', { exact: true }).last().click()
  await command('Toggle fold')
  assert.doesNotMatch(await editor.innerText(), /JSON[.]parse/)
  await click('Diagram')
  await page.getByRole('region', { name: 'Direct relationships for readCache' }).waitFor()
  await click('Flow')
  const flow = page.getByRole('region', { name: 'Branch flow for readCache' })
  await flow.waitFor()
  assert.deepEqual(await flow.locator('.flow-node span').allTextContents(), [
    'const entry = cache.get(key)', 'if (entry === undefined)', 'return null', 'return JSON.parse(entry)',
  ])
  const selected = flow.locator('[data-current=true] .flow-node span')
  await flow.getByRole('button', { name: 'Yes · entry === undefined, to line 17' }).press('Enter')
  assert.equal(await selected.innerText(), 'return null')
  await flow.getByRole('button', { name: 'No · entry === undefined, to line 18' }).press('Space')
  assert.equal(await selected.innerText(), 'return JSON.parse(entry)')
  assert.doesNotMatch(await editor.innerText(), /JSON[.]parse/)
  await flow.getByRole('button', { name: 'return JSON.parse(entry), line 18' }).press('Enter')
  assert.equal(await flow.locator('.branch-details code').textContent(), statement)
  await flow.getByRole('button', { name: 'Show source at line 18' }).press('Enter')
  assert.equal(await active.innerText(), statement)
  assert.ok(await editor.evaluate(el => el === document.activeElement))

  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('consecutive bindings preserve order, long-line anchors and invalidation on extra work', async t => {
  const text = [
    'function check(raw, limit) {',
    '  if (!raw) return false;',
    '  /* const value = raw.value' + ' '.repeat(180) + '*/ const value = raw.value',
    '  const ready = raw.ready',
    '  if (!ready) return false',
    '  return value > limit',
    '}',
  ].join('\n')
  const { page, editor, key, click, status, errors } = await openReader(t, '/demo/check.js', text)
  await key('F8')
  await click('Diagram')
  const flow = page.getByRole('region', { name: 'Branch flow for check' })
  await flow.waitFor()
  await click('No · !raw, to line 3')
  assert.equal(await flow.locator('[data-current=true] span').innerText(), 'const value = raw.value')
  await click('const value = raw.value, line 3')
  assert.match(await flow.locator('.branch-details p').innerText(), /next declaration is on line 4/)
  assert.match(await flow.locator('.branch-details code').innerText(), /\*\/ const value = raw.value$/)
  await key('Escape')
  await key('ArrowDown')
  await key('Enter')
  assert.match(await flow.locator('.branch-details p').innerText(), /condition is on line 5/)
  await editor.focus()
  for (const extra of ['  const after = ready', '  audit()']) {
    await key('ControlOrMeta+a')
    await page.keyboard.insertText(text.replace('  return value', extra + '\n  return value'))
    await status('Unsaved')
    await flow.waitFor({ state: 'hidden' })
    assert.equal(await page.getByRole('button', { name: 'Flow', exact: true }).count(), 0)
    await key('ControlOrMeta+z')
    await status('Saved')
    await flow.waitFor()
    assert.equal(await flow.locator('[data-current=true], .branch-details').count(), 0)
  }
  assert.deepEqual(errors, [])
})
