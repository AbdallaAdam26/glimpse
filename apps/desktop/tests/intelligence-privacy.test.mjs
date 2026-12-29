import assert from 'node:assert/strict'
import test from 'node:test'
import { sourceWarnings } from '../src/editor/sourceWarnings.ts'
import { mountWithClock } from './intelligence-fixture.mjs'

const path = '/project/sample.js'
const workspace = { id: 'project', relativePath: 'sample.js' }
const block = assignment => [
  'function decode(raw) {',
  '  ' + assignment,
  '  return JSON.parse(raw)',
  '}',
].join('\n')

async function setup(t) {
  const page = await mountWithClock(t)
  await page.evaluate(workspace => {
    window.checks = []
    window.__TAURI_INTERNALS__ = {
      invoke: async (command, args) => {
        checks.push({ command, args })
        throw new Error('Offline fixture')
      },
    }
    render({ workspace, dirty: true })
  }, workspace)
  const select = (text, line = 2, revision = 0) => page.evaluate(input => window.select(input), {
    path, text: 'const prefix = 0\r\n' + text.replaceAll('\n', '\r\n'), line, revision, enabled: true,
  })
  const review = page.getByRole('region', { name: 'AI access' })
  const warning = 'Possible sensitive text. Provider explanations blocked.'
  async function inspectFlagged(assignment, revision) {
    const source = block(assignment)
    await select(source, 2, revision)
    await page.clock.runFor(1000)
    assert.equal(await page.evaluate(() => requests.length), 0, assignment)
    const local = page.getByRole('group', { name: 'Local parser evidence' })
    assert.match(await local.innerText(), /JSON/)
    await page.getByRole('button', { name: 'Review AI access' }).press('Enter')
    assert.ok(await review.getByText(warning, { exact: true }).isVisible(), assignment)
    assert.doesNotMatch(await review.textContent(), /fixture|refreshToken|clientSecret/)
    await review.getByRole('button', { name: 'Review source' }).press('Space')
    assert.equal(await review.getByLabel('Reviewed source').textContent(), source)
    assert.match(await review.innerText(), /Unsaved changes/)
    const warnings = review.getByRole('list', { name: 'Sensitive text warnings' })
    assert.deepEqual(await warnings.getByRole('listitem').allTextContents(), ['L3 · Possible credential'])
    assert.equal(await warnings.getByRole('button', { name: 'Jump to line 3 · Possible credential', exact: true }).count(), 1)
    assert.doesNotMatch(await warnings.innerHTML(), /fixture/)
    assert.equal(await page.getByRole('button', { name: /^(Retry|Cancel)$/ }).count(), 0)
  }
  return { page, select, inspectFlagged, review, warning }
}

test('new protected assignment spellings block independently and only workspace identity reaches preflight', async t => {
  const { page, inspectFlagged } = await setup(t)
  const assignments = [
    'const refreshToken = "fixture"',
    "const REFRESH_TOKEN = 'fixture'",
    'const config = { "Refresh-Token": "fixture" }',
    'const clientSecret = `fixture`',
    'const CLIENT_SECRET = "fixture"',
    "const config = { 'client-secret': 'fixture' }",
  ]
  for (const [revision, assignment] of assignments.entries()) await inspectFlagged(assignment, revision)
  await page.clock.runFor(16_000)
  assert.deepEqual(await page.evaluate(() => checks), assignments.map(() => ({
    command: 'explanation_preflight', args: { ...workspace, path },
  })))
  assert.deepEqual(await page.evaluate(() => [requests.length, jumps]), [0, []])
})

test('literal headers independently block dispatch and target the opening source line', async t => {
  const { page, inspectFlagged, review } = await setup(t)
  const assignments = [
    'const aUtHoRiZaTiOn = "Bearer fixture"',
    "const headers = { 'PROXY-authorization': 'Basic fixture' }",
    'const headers = { "x-Api-kEy": "fixture" }',
    'const headers = { Authorization: `Bearer ${settings.value}` }',
    'const headers = { "Proxy-Authorization": `\nfixture\n` }',
  ]
  for (const [revision, assignment] of assignments.entries()) {
    await inspectFlagged(assignment, revision)
    await review.getByRole('button', { name: 'Jump to line 3 · Possible credential' }).press('Enter')
  }
  assert.deepEqual(await page.evaluate(() => jumps), assignments.map(() => 3))
  assert.equal(await page.evaluate(() => requests.length), 0)
})

test('header warnings jump to distinct absolute lines without exposing header values', async t => {
  const { page, select, review } = await setup(t)
  await select(block([
    'const headers = {',
    '    Authorization: "Bearer fixture",',
    '    "Proxy-Authorization": "Basic fixture",',
    '    "X-API-Key": `',
    'fixture`',
    '  }',
  ].join('\n')))
  await page.clock.runFor(1000)
  await page.getByRole('button', { name: 'Review AI access' }).press('Enter')
  await review.getByRole('button', { name: 'Review source' }).press('Space')
  const warnings = review.getByRole('list', { name: 'Sensitive text warnings' })
  assert.doesNotMatch(await warnings.innerHTML(), /Bearer|Basic|fixture|Authorization|X-API-Key/i)
  const lines = [4, 5, 6]
  assert.equal(await warnings.getByRole('button').count(), lines.length)
  for (const line of lines) {
    await warnings.getByRole('button', { name: 'Jump to line ' + line + ' · Possible credential', exact: true }).press('Space')
  }
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [lines, 0])
  assert.deepEqual(await page.evaluate(() => checks), [{ command: 'explanation_preflight', args: { ...workspace, path } }])
})

test('complete JavaScript with protected values continuing onto another line warns at the opening quote', async t => {
  const { page, inspectFlagged } = await setup(t)
  const names = ['password', 'apiKey', 'accessToken', 'refreshToken', 'clientSecret']
  for (const [revision, name] of names.entries()) {
    await inspectFlagged('const ' + name + ' = `\nfixture\n`', revision)
  }
  for (const [index, quote] of ["'", '"'].entries()) {
    await inspectFlagged('const clientSecret = ' + quote + 'fixture\\\nfixture' + quote, names.length + index)
  }
  assert.equal(await page.evaluate(() => requests.length), 0)
})

test('unfinished drafts never dispatch and a clean switch restores only the new selection', async t => {
  const { page, select, review, warning } = await setup(t)
  const drafts = [
    'password = "', "apiKey = 'fixture", 'accessToken = "$NAME',
    'refreshToken = "${settings.value}', 'clientSecret = `',
    'headers = { Authorization: "Bearer fixture', "headers = { 'Proxy-Authorization': '$NAME",
    'headers = { "X-API-Key": `',
  ]
  for (const [revision, draft] of drafts.entries()) {
    const draftBlock = block('const ' + draft)
    assert.deepEqual(sourceWarnings(draftBlock), [{ line: 2, kind: 'credential' }])
    await select(draftBlock, 2, revision)
    await page.clock.runFor(500)
    assert.equal(await page.evaluate(() => requests.length), 0, draft)
  }
  const flagged = block('const refreshToken = `\nfixture\n`')
  const clean = [
    'function read(raw) {',
    '  const config = { token: "fixture", secret: "fixture", clientSecretHint: "fixture", my_refreshToken: "fixture" }',
    '  const refreshToken = ""',
    '  const clientSecret = `${settings.value}`',
    '  const CLIENT_SECRET = "$NAME"',
    '  const headers = { Authorization: "", "Proxy-Authorization": "$NAME", "X-API-Key": `${settings.value}` }',
    '  const other = { ProxyAuthorization: "fixture", Proxy_Authorization: "fixture", XApiKey: "fixture", X_API_Key: "fixture" }',
    '  const hints = { myAuthorization: "fixture", "Other-X-API-Key": "fixture", "Proxy-Authorization-Hint": "fixture" }',
    '  return JSON.parse(raw)',
    '}',
  ].join('\n')
  const text = flagged + '\n' + clean
  await select(text, 2, drafts.length)
  await page.clock.runFor(500)
  await page.getByRole('button', { name: 'Review AI access' }).press('Enter')
  await review.getByText(warning).waitFor()
  await select(text, flagged.split('\n').length + 2, drafts.length)
  assert.equal(await review.count(), 0)
  await page.clock.runFor(399)
  assert.equal(await page.evaluate(() => requests.length), 0)
  await page.clock.runFor(1)
  const from = ('const prefix = 0\n' + flagged + '\n').length
  const [target] = await page.evaluate(() => requests.map(r => r.target))
  assert.deepEqual(target, { requestId: target.requestId, revision: drafts.length, from, to: from + clean.length })
  await page.evaluate(() => answer(0, 'Clean selection'))
  await page.getByText('Provider explanation').press('Enter')
  await page.getByText('Clean selection').waitFor()
  await page.getByRole('button', { name: 'Review AI access' }).press('Enter')
  assert.equal(await review.getByText(warning).count(), 0)
  await review.getByRole('button', { name: 'Review source' }).press('Enter')
  assert.equal(await review.getByRole('list').count(), 0)
  assert.equal(await page.evaluate(() => requests.length), 1)
})
