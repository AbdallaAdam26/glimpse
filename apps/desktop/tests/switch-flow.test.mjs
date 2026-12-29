import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

async function setup(t, extension, text) {
  const app = await openReader(t, '/demo/pick.' + extension, text)
  const flow = app.page.getByRole('region', { name: 'Branch flow for pick' })
  const details = flow.getByRole('region', { name: /Branch details/ })
  const selected = flow.locator('[data-current=true] .flow-node span')
  const pressed = () => flow.locator('[aria-pressed=true]').allTextContents()
  return { ...app, flow, details, selected, pressed }
}

test('JS switch traces strict string and number matches and a final default by keyboard', async t => {
  const source = [
    'function pick(key) {',
    '  switch (key) {',
    '    case "1": return text;',
    '    case 1: throw error;',
    '    default: return other;',
    '  }',
    '}',
  ].join('\n')
  const { page, editor, key, click, flow, details, selected, pressed, status, errors, calls } = await setup(t, 'js', source)
  await page.setViewportSize({ width: 320, height: 480 })
  await key('F8')
  await click('Diagram')
  await flow.waitFor()
  assert.match(await flow.innerText(), /key strictly equals.*===.*no case matches.*default/)
  assert.deepEqual(await flow.locator('.flow-node span').allTextContents(),
    ['case "1":', 'return text;', 'case 1:', 'throw error;', 'return other;'])
  const first = flow.getByRole('button', { name: 'case "1": line 3' })
  await first.press('Enter')
  assert.match(await details.innerText(), /key === "1".*next case on line 4/)
  assert.equal(await details.locator('code').textContent(), '    case "1": return text;')
  await key('Escape')
  assert.ok(await first.evaluate(el => el === document.activeElement))
  await key('ArrowRight')
  await key('Space')
  assert.equal(await selected.textContent(), 'case 1:')
  await click('Yes · key === 1, to line 4')
  assert.deepEqual(await pressed(), ['No', 'Yes'])
  assert.equal(await selected.textContent(), 'throw error;')
  await key('ArrowRight')
  await key('Enter')
  assert.match(await details.innerText(), /key === 1\./)
  await click('No · key === 1, to line 5')
  assert.deepEqual(await pressed(), ['No', 'No'])
  assert.equal(await selected.textContent(), 'return other;')
  await key('End')
  await key('Enter')
  assert.match(await details.innerText(), /default.*no case strictly matches key/)
  assert.ok(await flow.evaluate(el => el.scrollWidth <= el.clientWidth && document.body.scrollWidth <= innerWidth))
  await editor.focus()
  await key('ControlOrMeta+a')
  await page.keyboard.insertText(source.replace('case "1"', 'case 1'))
  await status('Unsaved')
  await flow.waitFor({ state: 'hidden' })
  assert.equal(await page.getByRole('button', { name: 'Flow', exact: true }).count(), 0)
  await key('ControlOrMeta+z')
  await status('Saved')
  await flow.waitFor()
  assert.deepEqual(await pressed(), [])
  assert.equal(await details.count(), 0)
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('folded TS switch keeps Relationships and jumps to the case keyword and distinct exit lines', async t => {
  const lines = [
    'function pick(state: string) {',
    '  switch (state) {',
    '    case',
    "      'ready':",
    '      return start();',
    '    default:',
    '      throw unavailable;',
    '  }',
    '}',
  ]
  const { command, key, click, page, editor, flow, details, active, errors, calls } = await setup(t, 'ts', lines.join('\r\n'))
  await command('Summary')
  const fold = editor.locator('.glimpse-fold').first()
  await fold.waitFor()
  await key('F8')
  await click('Diagram')
  await page.getByRole('region', { name: 'Direct relationships for pick' }).waitFor()
  await click('Flow')
  await click("case 'ready': line 3")
  assert.match(await details.innerText(), /state === 'ready'.*exit on line 5.*default exit on line 7/)
  assert.equal(await details.locator('code').textContent(), lines[2])
  assert.ok(await fold.isVisible())
  await key('Tab')
  await key('Enter')
  assert.equal(await active.innerText(), lines[2])
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  for (const line of [5, 7]) {
    await click(lines[line - 1].trim() + ', line ' + line)
    assert.equal(await details.locator('code').textContent(), lines[line - 1])
    await flow.getByRole('button', { name: 'Show source at line ' + line }).press('Enter')
    assert.equal(await active.innerText(), lines[line - 1])
  }
  assert.deepEqual(await calls(), [['open_file', {}]])
  assert.deepEqual(errors, [])
})

test('unsupported switches retain Relationships without presenting a trace', async t => {
  const cases = [
    'case 1: case 2: return read(); default: return 0;',
    'case 1: break; default: return read();',
    'case probe(): return read(); default: return 0;',
    'case 1: return read();',
    'case 1: return read(); case 1.0: throw err; default: return 0;',
  ]
  const source = cases.map((body, index) => 'function check' + index + '(key) { switch (key) { ' + body + ' } }')
  const { page, editor, key, click, errors } = await openReader(t, '/demo/check.js', source.join('\n'))
  await key('F8')
  await click('Diagram')
  for (const index of cases.keys()) {
    if (index) await editor.getByText('check' + index, { exact: true }).click()
    await page.getByRole('region', { name: 'Direct relationships for check' + index }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Flow', exact: true }).count(), 0)
    assert.equal(await page.getByRole('region', { name: /Branch flow/ }).count(), 0)
  }
  assert.deepEqual(errors, [])
})

test('a shortened same-line excerpt stays on the selected case despite spacing', async t => {
  const space = ' '.repeat(180)
  const source = 'function pick(key) { switch (key) {' + space + 'case  1 : return a;' + space +
    'case 10: return b; default: throw error; } }'
  const { key, click, details, errors } = await setup(t, 'js', source)
  await key('F8')
  await click('Diagram')
  await click('case 1: line 1')
  const excerpt = await details.locator('code').textContent()
  assert.ok(source.includes(excerpt))
  assert.match(excerpt, /case  1 : return a;/)
  assert.doesNotMatch(excerpt, /case 10/)
  await details.getByText('Line excerpt shortened').waitFor()
  assert.deepEqual(errors, [])
})

test('switch excerpts follow parsed keywords past string and comment decoys and identical exits', async t => {
  const gap = ' '.repeat(180)
  const source = [
    'function pick(key) { switch (key) { case 1: return "😀 case 2: return value;";',
    '/* case 3: throw error; default: return value; */',
    'case 2: return value;',
    'case 3: throw error;',
    'default: return value;',
    '} }',
  ].join(gap)
  const { key, click, flow, details, errors } = await setup(t, 'js', source)
  await key('F8')
  await click('Diagram')
  const nodes = flow.locator('.flow-node')
  const second = source.lastIndexOf('case 2:')
  const third = source.lastIndexOf('case 3:')
  const fallback = source.lastIndexOf('default:')
  const columns = [second, second + 'case 2: '.length, third, third + 'case 3: '.length, fallback + 'default: '.length]
  for (const [index, column] of columns.entries()) {
    await nodes.nth(index + 2).press('Enter')
    assert.equal(await details.locator('code').textContent(), source.slice(column - 24, column + 136))
  }
  assert.deepEqual(errors, [])
})
