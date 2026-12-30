import assert from 'node:assert/strict'
import test from 'node:test'
import { openBlockPicker } from './blockPickerFixture.mjs'

const source = [
  'function start() { return decode(data) }',
  'function decode(raw: string) {',
  '  if (!raw) return null',
  '  return JSON.parse(raw)',
  '}',
].join('\r\n')

async function setup(t, text = source, locked = false) {
  const app = await openBlockPicker(t, text, locked)
  const { page, key, input, rows } = app
  const panel = page.getByRole('complementary', { name: 'Context' })
  const local = panel.getByRole('group', { name: 'Local parser evidence' })
  const browse = panel.getByRole('button', { name: 'Browse block summaries' })
  const back = panel.getByRole('button', { name: 'Back', exact: true })
  const disclosure = label => local.locator('summary').filter({ hasText: label })
  const open = label => disclosure(label).evaluate(el => el.closest('details').open)
  async function choose(label) {
    await browse.press('Enter')
    await input.fill('decode')
    await rows.first().waitFor()
    await key('Tab')
    await key('ArrowRight')
    if (label === 'Trade-offs') await key('ArrowRight')
    assert.ok(await app.mode(label).isChecked())
    const text = await rows.locator('small').innerText()
    await key('Enter')
    return text
  }
  return { ...app, panel, local, back, disclosure, open, choose }
}

test('Context opens the chosen folded observation and Back returns to the precise read-only origin', async t => {
  const { page, editor, key, active, command, choose, local, back, open, calls, errors } = await setup(t, source, true)
  await page.setViewportSize({ width: 320, height: 540 })
  await command('Summary')
  await key('Escape')
  await key('ArrowRight')
  await key('ArrowRight')
  await key('F8')
  const strength = await choose('Strengths')
  await active.filter({ hasText: 'if (!raw)' }).waitFor()
  await local.getByRole('button', { name: 'Strength · ' + strength + ' · line 3' }).waitFor()
  assert.ok(!await open('Trade-offs'))
  assert.ok(await local.getByRole('button', { name: /^Strength ·/ }).evaluate(node => {
    const frame = node.closest('section').getBoundingClientRect()
    const row = node.getBoundingClientRect()
    return row.top < frame.bottom && row.bottom > frame.top
  }))
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  await back.press('Enter')
  await active.filter({ hasText: 'function start' }).waitFor()
  await key('Shift+ArrowRight')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'n')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('same-block observations reopen after manual collapse, clear on Back and refresh after edits', async t => {
  const { page, editor, key, active, choose, local, back, disclosure, open, status, calls, errors } = await setup(t)
  await key('ArrowDown')
  await key('F8')
  const tradeoff = await choose('Trade-offs')
  const row = local.getByRole('button', { name: 'Trade-off · ' + tradeoff + ' · line 4' })
  await row.waitFor()
  assert.ok(!await open('Strengths'))
  await disclosure('Trade-offs').press('Space')
  assert.ok(!await open('Trade-offs'))
  await choose('Trade-offs')
  await row.waitFor()
  await back.press('Enter')
  assert.ok(!await open('Trade-offs'))
  await back.press('Enter')
  await active.filter({ hasText: 'function decode' }).waitFor()
  await choose('Strengths')
  assert.ok(await open('Strengths'))
  await choose('Trade-offs')
  await row.waitFor()
  assert.ok(!await open('Strengths'))
  await key('End')
  await page.keyboard.insertText(' ')
  await status('Unsaved')
  await disclosure('Trade-offs').waitFor()
  assert.ok(!await open('Trade-offs'))
  assert.equal(await back.count(), 0)
  await key('ControlOrMeta+z')
  await status('Saved')
  await disclosure('Trade-offs').waitFor()
  assert.ok(!await open('Trade-offs'))
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('editor Back clears same-block expansion and ordinary picker jumps leave disclosures closed', async t => {
  const { key, active, choose, open, browse, mode, errors } = await setup(t)
  await key('ArrowDown')
  await key('F8')
  await choose('Trade-offs')
  await active.filter({ hasText: 'return JSON.parse' }).waitFor()
  assert.ok(await open('Trade-offs'))
  await key('Alt+ArrowLeft')
  await active.filter({ hasText: 'function decode' }).waitFor()
  assert.ok(!await open('Trade-offs'))
  await browse()
  await mode('Strengths').click()
  await key('Enter')
  await active.filter({ hasText: 'if (!raw)' }).waitFor()
  assert.ok(!await open('Strengths'))
  assert.deepEqual(errors, [])
})

test('partial digests leave local disclosures closed', async t => {
  const text = source + '\nfunction ' + 'x'.repeat(129) + '() {}'
  const { key, active, choose, open, errors } = await setup(t, text)
  await key('F8')
  await choose('Trade-offs')
  await active.filter({ hasText: 'return JSON.parse' }).waitFor()
  assert.ok(!await open('Trade-offs'))
  assert.deepEqual(errors, [])
})
