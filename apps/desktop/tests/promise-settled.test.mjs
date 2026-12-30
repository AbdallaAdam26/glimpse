import assert from 'node:assert/strict'
import test from 'node:test'
import { openBlockPicker } from './blockPickerFixture.mjs'

const expression = 'Promise.allSettled([first(), second()])'
const examples = [
  ['js', ['function collect() {', '  return ' + expression, '}'], 2],
  ['ts', ['async function collect() {', '  const outcomes = await', '    ' + expression, '  return outcomes', '}'], 3],
]

for (const [ext, lines, line] of examples) {
  test(ext + ' allSettled observations link to the folded call and follow an unsaved switch to all', async t => {
    const source = lines.join('\r\n')
    const app = await openBlockPicker(t, source, false, '/demo/collect.' + ext)
    const { page, key, command, editor, active, browse, mode, rows, status, calls, errors } = app
    const requests = []
    page.on('request', request => {
      if (['fetch', 'xhr'].includes(request.resourceType())) requests.push(request.url())
    })
    const local = page.getByRole('group', { name: 'Local parser evidence' })
    const claim = label => local.getByRole('button', { name: new RegExp('^' + label + ' · .* · line ' + line + '$') })
    const strength = claim('Strength')
    const tradeoff = claim('Trade-off')
    const statement = lines[line - 1].trim()
    const checkJump = async () => {
      await active.filter({ hasText: statement }).waitFor()
      assert.ok(await editor.evaluate(el => el === document.activeElement))
      await key('Alt+ArrowLeft')
      await active.filter({ hasText: 'function collect' }).waitFor()
    }

    await command('Summary')
    await editor.locator('.glimpse-fold').first().waitFor()
    await key('Escape')
    await key('F8')
    const behavior = claim('Behavior').locator('span')
    const details = local.locator('summary').filter({ hasText: /^Behavior/ })
    assert.ok(await behavior.isHidden())
    await details.press('Enter')
    assert.match(await behavior.innerText(), /reports each outcome in input order.*synchronous throw.*prevents the call/i)
    await local.getByText('Strengths', { exact: true }).press('Space')
    await local.locator('summary').filter({ hasText: 'Trade-offs' }).press('Space')
    const benefit = await strength.locator('span').innerText()
    const cost = await tradeoff.locator('span').innerText()
    assert.match(benefit, /fulfilled values and rejection reasons.*together/i)
    assert.match(cost, /after a rejection.*waits for the slowest input/i)
    assert.doesNotMatch(await local.innerText(), /parallel|guaranteed success|always succeeds/i)
    const link = ext === 'js' ? strength : tradeoff
    await link.focus()
    assert.equal(await local.locator('.explanation-evidence code').innerText(), statement)
    assert.ok(!(await editor.innerText()).includes(expression))
    await key('Enter')
    await checkJump()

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
    if (ext === 'ts') await key('ArrowLeft')
    await key('Enter')
    await checkJump()

    await editor.getByText('allSettled', { exact: true }).dblclick()
    await page.keyboard.insertText('all')
    await status('Unsaved')
    await details.press('Enter')
    await behavior.filter({ hasText: 'Promise.all fulfills' }).waitFor()
    assert.equal(await local.getByText('Strengths', { exact: true }).count(), 0)
    assert.doesNotMatch(await local.textContent(), /allSettled|slowest/)
    await local.locator('summary').filter({ hasText: 'Trade-offs' }).press('Space')
    const rejection = 'If any input rejects, the combined promise rejects.'
    assert.equal(await tradeoff.locator('span').innerText(), rejection)
    await browse()
    await mode('Strengths').click()
    assert.equal(await rows.count(), 0)
    await mode('Trade-offs').click()
    assert.equal(await rows.locator('small').innerText(), rejection)
    await key('Escape')
    await editor.focus()
    await key('ControlOrMeta+z')
    await status('Saved')
    await local.getByText('Strengths', { exact: true }).waitFor()
    assert.ok((await local.textContent()).includes(benefit))
    assert.ok((await local.textContent()).includes(cost))
    assert.ok(!(await local.textContent()).includes(rejection))
    await browse()
    await mode('Strengths').click()
    assert.equal(await rows.locator('small').innerText(), benefit)
    await mode('Trade-offs').click()
    assert.equal(await rows.locator('small').innerText(), cost)
    await key('Escape')
    assert.deepEqual(await calls(), [['open_file', {}]])
    assert.deepEqual(requests, [])
    assert.deepEqual(errors, [])
  })
}

test('a local Promise parameter excludes global outcome claims in both readers', async t => {
  const text = 'function collect(Promise) {\n  return ' + expression + '\n}'
  const { page, key, browse, mode, calls, errors } = await openBlockPicker(t, text, true, '/demo/shadow.js')
  await key('F8')
  const panel = page.getByRole('complementary', { name: 'Context' })
  await panel.getByRole('button', { name: 'Show collect at line 1' }).waitFor()
  assert.doesNotMatch(await panel.textContent(), /Strengths|Trade-offs|slowest|each outcome|combined promise/i)
  await browse()
  assert.equal(await mode('Strengths').count(), 0)
  assert.equal(await mode('Trade-offs').count(), 0)
  await key('Escape')
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})
