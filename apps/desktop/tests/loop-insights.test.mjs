import assert from 'node:assert/strict'
import test from 'node:test'
import { openBlockPicker } from './blockPickerFixture.mjs'

const script = type => [
  'async function processItems(items' + type + ') {',
  '  for (const item of items) {',
  '    await work(item)',
  '  }',
  '}',
]

const python = [
  'async def run(items):',
  '    """🌱"""',
  '    for item in items:',
  '        await work(item)',
]

const rust = [
  'async fn run(items: Items) {',
  '    for item in items {',
  '        work(item)',
  '            .await;',
  '    }',
  '}',
]

for (const [extension, lines, line] of [
  ['js', script(''), 3], ['ts', script(': string[]'), 3],
  ['py', python, 4], ['rs', rust, 4],
]) {
  test(extension + ' links both loop observations to the folded await and refreshes after edits and undo', async t => {
    const source = lines.join('\r\n')
    const statement = lines[line - 1].trim()
    const app = await openBlockPicker(t, source, false, '/tmp/loop.' + extension)
    const { page, editor, active, command, key, browse, mode, rows, status, calls, errors } = app
    const requests = []
    page.on('request', request => {
      if (['fetch', 'xhr'].includes(request.resourceType())) requests.push(request.url())
    })
    const panel = page.getByRole('complementary', { name: 'Context' })
    const local = panel.getByRole('group', { name: 'Local parser evidence' })
    const claim = pattern => local.getByRole('button', { name: new RegExp(pattern.source + '.*line ' + line + '$', 'i') })
    const strength = claim(/^Strength /)
    const tradeoff = claim(/^Trade-off /)
    const folds = editor.locator('.glimpse-fold')

    await command('Summary')
    await folds.first().waitFor()
    await key('F8')
    const behavior = claim(/^(Behavior|Block summary) .*awaits work\(item\)/)
    await behavior.waitFor()
    await local.getByText('Strengths', { exact: true }).press('Space')
    await local.locator('summary').filter({ hasText: 'Trade-offs' }).press('Space')
    const benefit = await strength.locator('span').innerText()
    const cost = await tradeoff.locator('span').innerText()
    assert.match(benefit, /waits.*iteration.*do not overlap/i)
    assert.match(cost, /add up/i)
    const link = extension === 'js' || extension === 'py' ? strength : tradeoff
    await link.focus()
    assert.equal(await local.locator('.explanation-evidence code').innerText(), statement)
    assert.ok(!(await editor.innerText()).includes(statement))
    await key('Enter')
    await active.filter({ hasText: statement }).waitFor()

    await command('Source')
    if (extension === 'py' || extension === 'rs') {
      await editor.getByText('item', { exact: true }).last().dblclick()
      await page.keyboard.insertText('elsewhere')
      assert.match(await editor.innerText(), /work\(elsewhere\)/)
    } else {
      await editor.getByText('await', { exact: true }).dblclick()
      await key('Backspace')
      assert.ok(!(await editor.innerText()).includes('await'))
    }
    await status('Unsaved')
    await behavior.waitFor({ state: 'hidden' })
    const callLine = extension === 'rs' ? 3 : line
    await panel.getByRole('button', { name: 'call work, line ' + callLine, exact: true }).waitFor()
    assert.equal(await local.getByText(/Strengths|Trade-offs/).count(), 0)
    await browse()
    assert.equal(await mode('Strengths').count(), 0)
    assert.equal(await mode('Trade-offs').count(), 0)
    await key('Escape')
    await key('ControlOrMeta+z')
    await status('Saved')
    await behavior.waitFor()
    await local.getByText('Strengths', { exact: true }).waitFor()
    await local.locator('summary').filter({ hasText: 'Trade-offs' }).waitFor()
    await app.click('Close context')

    await key('ControlOrMeta+Home')
    await command('Summary')
    await folds.first().waitFor()
    await browse()
    await key('Tab')
    await key('ArrowRight')
    assert.ok(await mode('Strengths').isChecked())
    assert.equal(await rows.locator('small').innerText(), benefit)
    assert.equal(await rows.locator('.symbol-location').innerText(), 'L' + line)
    await key('ArrowRight')
    assert.ok(await mode('Trade-offs').isChecked())
    assert.equal(await rows.locator('small').innerText(), cost)
    assert.equal(await rows.locator('.symbol-location').innerText(), 'L' + line)
    if (link === tradeoff) await key('ArrowLeft')
    assert.ok(!(await editor.innerText()).includes(statement))
    await key('Enter')
    await active.filter({ hasText: statement }).waitFor()
    await key('Shift+End')
    assert.equal(await page.evaluate(() => getSelection().toString()), statement)
    assert.deepEqual(await calls(), [['open_file', {}]])
    assert.deepEqual(requests, [])
    assert.deepEqual(errors, [])
  })
}
