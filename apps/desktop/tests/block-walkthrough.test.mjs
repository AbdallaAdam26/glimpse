import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const focused = locator => locator.evaluate(node => node === document.activeElement)

async function open(t, extension, text) {
  const app = await openReader(t, '/project/read.' + extension, text)
  const { page } = app
  const requests = []
  page.on('request', request => {
    if (['fetch', 'xhr'].includes(request.resourceType())) requests.push(request.url())
  })
  const panel = page.getByRole('complementary', { name: 'Context' })
  const toggle = panel.getByRole('button', { name: 'Walkthrough', exact: true })
  const steps = panel.getByRole('region', { name: /walkthrough/i })
  const next = steps.getByRole('button', { name: 'Next step' })
  const previous = steps.getByRole('button', { name: 'Previous step' })
  const show = steps.getByRole('button', { name: /Show source/ })
  async function step(kind, row, excerpt) {
    await steps.getByText(kind, { exact: true }).waitFor()
    await steps.getByText('L' + row, { exact: true }).waitFor()
    assert.equal(await steps.locator('code').innerText(), excerpt.trim())
  }
  async function check() {
    assert.deepEqual(await app.calls(), [['open_file', {}]])
    assert.deepEqual(requests, [])
    assert.deepEqual(app.errors, [])
  }
  return { ...app, panel, toggle, steps, next, previous, show, step, check }
}

test('F8 walks folded TypeScript in source order and only Show source reveals the chosen line', async t => {
  const text = 'function read(id: string) {\r\n  if (!id) return null\r\n  audit(id)\r\n  return lookup(id)\r\n}'
  const { key, command, editor, active, toggle, steps, next, previous, show, check } = await open(t, 'ts', text)
  await command('Summary')
  const fold = editor.locator('.glimpse-fold').first()
  await fold.waitFor()
  await key('F8')
  await toggle.waitFor()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await steps.count(), 0)
  await toggle.press('Enter')
  await steps.getByText('if (!id) return null', { exact: true }).waitFor()
  assert.ok(await focused(next))
  await steps.getByText('Local parser · Source order').waitFor()
  await steps.getByText('Step 1 of 3').waitFor()
  assert.equal(await steps.locator('code').count(), 1)
  await next.press('Enter')
  await steps.getByText('audit(id)', { exact: true }).waitFor()
  await steps.getByText('Call to audit', { exact: true }).waitFor()
  await steps.getByText('L3', { exact: true }).waitFor()
  await previous.press('Space')
  await steps.getByText('if (!id) return null', { exact: true }).waitFor()
  await show.focus()
  await key('End')
  await steps.getByText('return lookup(id)', { exact: true }).waitFor()
  await steps.getByText('Step 3 of 3').waitFor()
  await key('Home')
  await steps.getByText('if (!id) return null', { exact: true }).waitFor()
  await key('ArrowRight')
  await steps.getByText('audit(id)', { exact: true }).waitFor()
  assert.ok(await fold.isVisible())
  assert.doesNotMatch(await editor.innerText(), /audit/)
  assert.ok(await steps.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await show.press('Enter')
  assert.ok(await focused(editor))
  assert.match(await active.innerText(), /audit\(id\)/)
  await key('Alt+ArrowLeft')
  assert.match(await active.innerText(), /function read/)
  await check()
})

test('an edit or block change discards Python steps and Escape restores keyboard focus', async t => {
  const text = 'def first():\n    audit()\n    return 42\n\ndef second():\n    track()\n    return 7'
  const { key, page, editor, panel, toggle, steps, next, status, check } = await open(t, 'py', text)
  await key('F8')
  await toggle.press('Space')
  await next.click()
  await steps.getByText('return 42', { exact: true }).waitFor()
  await editor.getByText('42', { exact: true }).dblclick()
  await page.keyboard.insertText('71')
  await status('Unsaved')
  await steps.waitFor({ state: 'hidden' })
  await toggle.press('Enter')
  await steps.getByText('audit()', { exact: true }).waitFor()
  await next.click()
  await steps.getByText('return 71', { exact: true }).waitFor()
  await editor.getByText('second', { exact: true }).click()
  await panel.getByRole('button', { name: 'Show second at line 5' }).waitFor()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.press('Enter')
  await steps.getByText('track()', { exact: true }).waitFor()
  assert.doesNotMatch(await steps.innerText(), /audit|71/)
  await next.focus()
  await key('Escape')
  assert.ok(await focused(toggle))
  assert.equal(await steps.count(), 0)
  await key('Escape')
  await panel.waitFor({ state: 'hidden' })
  assert.ok(await focused(editor))
  await status('Unsaved')
  await check()
})

test('Rust skips imports and closing the walkthrough returns to the original mid-line caret', async t => {
  const text = 'fn read() {\n    use crate::fetch;\n    audit();\n    return fetch();\n}'
  const { page, editor, key, toggle, steps, next, check } = await open(t, 'rs', text)
  await editor.focus()
  await key('Control+Home')
  await key('ArrowRight')
  await key('F8')
  await toggle.press('Enter')
  await steps.getByText('audit();', { exact: true }).waitFor()
  await next.press('Enter')
  await steps.getByText('return fetch();', { exact: true }).waitFor()
  await key('Escape')
  assert.ok(await focused(toggle))
  await key('Escape')
  assert.ok(await focused(editor))
  await key('Shift+ArrowRight')
  assert.equal(await page.evaluate(() => getSelection().toString()), 'n')
  await check()
})

test('a single cited line keeps ordinary source evidence without a Walkthrough', async t => {
  const { key, panel, toggle, check } = await open(t, 'js', 'function read() { return lookup() }')
  await key('F8')
  const evidence = panel.getByRole('list', { name: 'Source evidence' })
  await evidence.getByRole('button', { name: /call lookup/ }).waitFor()
  assert.equal(await toggle.count(), 0)
  await check()
})

test('partial blocks with several evidence lines do not offer a walkthrough', async t => {
  const text = '/** ' + 'x'.repeat(810) + ' */\nfunction read() {\n  audit()\n  return 42\n}'
  const { editor, key, panel, toggle, check } = await open(t, 'js', text)
  await editor.getByText('read', { exact: true }).click()
  await key('F8')
  await panel.getByText(/Partial context/).waitFor()
  assert.equal(await panel.getByRole('list', { name: 'Source evidence' }).getByRole('listitem').count(), 2)
  assert.equal(await toggle.count(), 0)
  await check()
})

test('only explicit Context block steps resume Walkthrough at step one without scrolling or stealing focus', async t => {
  const source = [
    'function first() {', '  audit()', '  return 1', '}',
    'function second() {', '  track()', '  return 2', '}',
    'function short() { return 3 }',
  ].join('\n')
  const { page, editor, panel, key, toggle, steps, next, command, check } = await open(t, 'ts', source)
  const forward = panel.getByRole('button', { name: 'Next block' })
  const back = panel.getByRole('button', { name: 'Previous block' })
  await key('F8')
  await toggle.press('Enter')
  await next.press('Enter')
  await steps.getByText('Step 2 of 2').waitFor()
  await forward.press('Enter')
  await steps.getByText('track()', { exact: true }).waitFor()
  await steps.getByText('Step 1 of 2').waitFor()
  assert.ok(await focused(forward))
  assert.equal(await panel.getByRole('region', { name: 'second', exact: true }).evaluate(node => node.scrollTop), 0)
  await back.press('Space')
  await steps.getByText('audit()', { exact: true }).waitFor()
  assert.ok(await focused(back))
  await editor.getByText('second', { exact: true }).click()
  await panel.getByRole('button', { name: 'Show second at line 5' }).waitFor()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.press('Enter')
  assert.ok(await focused(next))
  await forward.press('Space')
  await panel.getByRole('button', { name: 'Show short at line 9' }).waitFor()
  assert.equal(await toggle.count(), 0)
  await back.press('Enter')
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.press('Enter')
  await command('Previous block')
  await panel.getByRole('button', { name: 'Show first at line 1' }).waitFor()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await check()
})

for (const extension of ['js', 'ts', 'py']) {
  test(extension + ' loop headers are keyboard steps with live source lines after an edit', async t => {
    const lines = extension === 'py' ? [
      'def drain(items, limit):',
      '    for item in items:',
      '        limit += item',
      '    while limit > 0:',
      '        limit -= 1',
    ] : [
      extension === 'ts' ? 'function drain(items: number[], limit: number) {' : 'function drain(items, limit) {',
      '  for (const item of items) {',
      '    limit += item',
      '  }',
      '  while (limit > 0) {',
      '    limit -= 1',
      '  }',
      '}',
    ]
    const index = extension === 'py' ? 3 : 4
    const { page, key, editor, active, toggle, steps, next, show, step, status, check } =
      await open(t, extension, lines.join('\r\n'))
    await key('F8')
    await toggle.press('Enter')
    assert.ok(await focused(next))
    await step('For loop', 2, lines[1])
    await key('ArrowRight')
    await step('While loop', index + 1, lines[index])
    assert.match(await active.innerText(), /drain/)
    await key('Tab')
    assert.ok(await focused(show))
    await key('Enter')
    assert.ok(await focused(editor))
    assert.equal((await active.innerText()).trim(), lines[index].trim())

    await active.getByText('0', { exact: true }).dblclick()
    await page.keyboard.insertText('12')
    await status('Unsaved')
    await steps.waitFor({ state: 'hidden' })
    await toggle.press('Space')
    await step('For loop', 2, lines[1])
    await key('End')
    await step('While loop', index + 1, lines[index].replace('0', '12'))
    await key('Home')
    await show.press('Enter')
    assert.equal((await active.innerText()).trim(), lines[1].trim())
    await key('ControlOrMeta+z')
    await status('Saved')
    await steps.waitFor({ state: 'hidden' })
    await check()
  })
}

test('loop keywords in strings and comments cannot create a walkthrough', async t => {
  const text = [
    'function describe() {',
    '  const label = "for (const item of items)"',
    '  // while (ready) {',
    '  return label',
    '}',
  ].join('\n')
  const { key, panel, toggle, check } = await open(t, 'js', text)
  await key('F8')
  const evidence = panel.getByRole('list', { name: 'Source evidence' })
  await panel.getByRole('button', { name: 'Show source evidence (1)' }).press('Enter')
  await evidence.getByRole('button', { name: /return label/ }).waitFor()
  assert.equal(await toggle.count(), 0)
  await check()
})

test('Rust Walkthrough reveals folded loop headers and invalidates steps on edit and undo', async t => {
  const lines = [
    'fn drain(items: &[i32], mut limit: i32) {',
    '    for item in items {',
    '        limit += *item;',
    '    }',
    '    while limit > 0 {',
    '        limit -= 1;',
    '    }',
    '    loop {',
    '        break;',
    '    }',
    '}',
  ]
  const { page, command, key, editor, active, toggle, steps, next, show, step, status, check } =
    await open(t, 'rs', lines.join('\r\n'))

  await command('Summary')
  const fold = editor.locator('.glimpse-fold').first()
  await fold.waitFor()
  await key('F8')
  await toggle.press('Enter')
  assert.ok(await focused(next))
  await step('For loop', 2, lines[1])
  await key('ArrowRight')
  await step('While loop', 5, lines[4])
  await key('ArrowDown')
  await step('Loop', 8, lines[7])
  assert.ok(await fold.isVisible())
  assert.doesNotMatch(await editor.innerText(), /for item|while limit|loop \{/)
  await key('Tab')
  assert.ok(await focused(show))
  await key('Enter')
  assert.ok(await focused(editor))
  assert.equal((await active.innerText()).trim(), 'loop {')

  await active.getByText('loop', { exact: true }).dblclick()
  await page.keyboard.insertText('while limit < 0')
  await status('Unsaved')
  await steps.waitFor({ state: 'hidden' })
  await toggle.press('Space')
  await step('For loop', 2, lines[1])
  await key('End')
  await step('While loop', 8, 'while limit < 0 {')
  await show.press('Enter')
  assert.equal((await active.innerText()).trim(), 'while limit < 0 {')
  await key('ControlOrMeta+z')
  await status('Saved')
  await steps.waitFor({ state: 'hidden' })
  assert.equal(await editor.innerText(), lines.join('\n'))
  await toggle.press('Enter')
  await key('End')
  await step('Loop', 8, lines[7])
  await key('ArrowLeft')
  await step('While loop', 5, lines[4])
  await show.press('Enter')
  assert.equal((await active.innerText()).trim(), lines[4].trim())
  await check()
})
