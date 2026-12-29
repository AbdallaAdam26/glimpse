import assert from 'node:assert/strict'
import test from 'node:test'
import { openBlockPicker } from './blockPickerFixture.mjs'

const statement = 'await work(item)'

for (const extension of ['js', 'ts']) {
  test(extension + ' links both loop observations to the folded await and refreshes after edits and undo', async t => {
    const source = [
      'async function processItems(items' + (extension === 'ts' ? ': string[]' : '') + ') {',
      '  for (const item of items) {',
      '    ' + statement,
      '  }',
      '}',
    ].join('\r\n')
    const app = await openBlockPicker(t, source, false, '/tmp/loop.' + extension)
    const { page, editor, active, command, key, browse, mode, rows, status, calls, errors } = app
    const requests = []
    page.on('request', request => {
      if (['fetch', 'xhr'].includes(request.resourceType())) requests.push(request.url())
    })
    const panel = page.getByRole('complementary', { name: 'Context' })
    const local = panel.getByRole('group', { name: 'Local parser evidence' })
    const strength = local.getByRole('button', { name: /^Strength .*line 3$/ })
    const tradeoff = local.getByRole('button', { name: /^Trade-off .*line 3$/ })
    const folds = editor.locator('.glimpse-fold')

    await command('Summary')
    await folds.first().waitFor()
    await key('F8')
    const behavior = local.getByRole('button', { name: /^(Behavior|Block summary) .*awaits work\(item\).*line 3$/i })
    await behavior.waitFor()
    await local.getByText('Strengths', { exact: true }).press('Space')
    await local.getByText('Trade-offs', { exact: true }).press('Space')
    const benefit = await strength.locator('span').innerText()
    const cost = await tradeoff.locator('span').innerText()
    assert.match(benefit, /waits.*iteration.*do not overlap/i)
    assert.match(cost, /add up/i)
    const link = extension === 'js' ? strength : tradeoff
    await link.focus()
    assert.equal(await local.locator('.explanation-evidence code').innerText(), statement)
    assert.ok(!(await editor.innerText()).includes(statement))
    await key('Enter')
    await active.filter({ hasText: statement }).waitFor()

    await command('Source')
    await editor.getByText('await', { exact: true }).dblclick()
    await key('Backspace')
    await status('Unsaved')
    assert.ok(!(await editor.innerText()).includes('await'))
    await behavior.waitFor({ state: 'hidden' })
    await panel.getByRole('button', { name: 'call work, line 3', exact: true }).waitFor()
    assert.equal(await local.getByText(/Strengths|Trade-offs/).count(), 0)
    await browse()
    assert.equal(await mode('Strengths').count(), 0)
    assert.equal(await mode('Trade-offs').count(), 0)
    await key('Escape')
    await key('ControlOrMeta+z')
    await status('Saved')
    await behavior.waitFor()
    await local.getByText('Strengths', { exact: true }).waitFor()
    await local.getByText('Trade-offs', { exact: true }).waitFor()
    await app.click('Close context')

    await key('ControlOrMeta+Home')
    await command('Summary')
    await folds.first().waitFor()
    await browse()
    await key('Tab')
    await key('ArrowRight')
    assert.ok(await mode('Strengths').isChecked())
    assert.equal(await rows.locator('small').innerText(), benefit)
    assert.equal(await rows.locator('.symbol-location').innerText(), 'L3')
    await key('ArrowRight')
    assert.ok(await mode('Trade-offs').isChecked())
    assert.equal(await rows.locator('small').innerText(), cost)
    assert.equal(await rows.locator('.symbol-location').innerText(), 'L3')
    if (extension === 'ts') await key('ArrowLeft')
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
