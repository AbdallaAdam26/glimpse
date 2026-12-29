import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { mount } from './intelligence-fixture.mjs'

const text = [
  'import { load } from "./data"',
  'function read(id) {',
  '  if (!id) return null',
  '  audit(id); trace(id)',
  '  return load(id)',
  '}',
].join('\r\n')

async function setup(t) {
  const page = await mount(t)
  const select = patch => page.evaluate(input => window.select(input), { text, line: 2, walkthrough: true, ...patch })
  const toggle = page.getByRole('button', { name: 'Walkthrough', exact: true })
  const region = page.getByRole('region', { name: 'Walkthrough', exact: true })
  const button = name => region.getByRole('button', { name, exact: true })
  const next = button('Next step')
  const previous = button('Previous step')
  const show = button('Show source')
  const code = region.locator('code')
  return { page, select, toggle, region, next, previous, show, code }
}

test('readCache distinguishes the missing entry guard from malformed JSON on the current step', async t => {
  const { page, select, toggle, region, next, show, code } = await setup(t)
  const fixture = await readFile(new URL('../../../tests/fixtures/reader/session.ts', import.meta.url), 'utf8')
  const visit = (text, revision) => select({ text, revision, path: 'session.ts', line: 15 })
  await page.setViewportSize({ width: 220, height: 540 })
  await visit(fixture, 0)
  const insight = region.getByRole('status').locator('.walkthrough-insight')
  await toggle.press('Enter')
  assert.equal(await insight.count(), 0)
  await page.keyboard.press('ArrowRight')
  assert.equal(await code.innerText(), 'if (entry === undefined) return null')
  assert.deepEqual(await insight.allTextContents(), ['The early return skips the call to JSON.parse.'])
  assert.ok(await next.evaluate(el => el === document.activeElement))
  await show.press('Enter')
  await page.keyboard.press('End')
  assert.equal(await code.innerText(), 'return JSON.parse(entry)')
  assert.deepEqual(await insight.allTextContents(), ['Malformed input can make JSON.parse throw a SyntaxError.'])
  assert.ok(await region.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.deepEqual(await page.evaluate(() => jumps), [17])
  await page.keyboard.press('Enter')
  assert.deepEqual(await page.evaluate(() => jumps), [17, 18])
  await visit(fixture.replace('JSON.parse(entry)', 'entry'), 1)
  assert.equal(await region.count(), 0)
  await toggle.press('Enter')
  await next.press('ArrowRight')
  assert.deepEqual(await insight.allTextContents(), ['Returns null when entry === undefined.'])
  await next.press('End')
  assert.equal(await insight.count(), 0)
  assert.doesNotMatch(await region.innerText(), /JSON|SyntaxError/)
  await page.evaluate(() => render({ text: 'stale' }))
  assert.equal(await toggle.count(), 0)
  assert.deepEqual(await page.evaluate(() => requests), [])
})

test('a loop step prefers the trade-off over both strength and behavior', async t => {
  const { select, toggle, region, next } = await setup(t)
  await select({ text: '\nasync function read(ids) {\n  for (const id of ids) {\n    await load(id)\n  }\n}' })
  await toggle.press('Enter')
  await next.press('End')
  assert.deepEqual(await region.locator('.walkthrough-insight').allTextContents(),
    ['Wait times can add up across iterations.'])
  await next.press('Home')
  assert.equal(await region.locator('.walkthrough-insight').count(), 0)
})

test('clipped lines and repeated call descriptions add no walkthrough insight', async t => {
  const { select, toggle, region, code, next } = await setup(t)
  await select({ text: '\nfunction read(x) {\n  const value = JSON.parse(x) // ' + 'x'.repeat(200) + '\n  return value\n}' })
  await toggle.press('Enter')
  assert.match(await code.innerText(), /…$/)
  assert.equal(await region.locator('.walkthrough-insight').count(), 0)
  await select({ text: '\nfunction read(x) {\n  audit(x)\n  log(x)\n}' })
  await toggle.press('Enter')
  assert.match(await region.innerText(), /Call to audit/)
  assert.equal(await region.locator('.walkthrough-insight').count(), 0)
  await next.press('End')
  assert.equal(await region.locator('.walkthrough-insight').count(), 0)
})

test('walkthrough shows one parser step in source order and only jumps on explicit activation', async t => {
  const { page, select, toggle, region, next, previous, show, code } = await setup(t)
  await select()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await page.locator('code').count(), 0)
  await toggle.press('Enter')
  assert.ok(await next.evaluate(el => el === document.activeElement))
  assert.match(await region.innerText(), /Local parser · Source order/)
  const step = async (index, line, description, excerpt) => {
    assert.equal(await code.count(), 1)
    assert.equal(await code.textContent(), excerpt)
    await region.getByText('Step ' + index + ' of 3', { exact: true }).waitFor()
    await region.getByText('L' + line, { exact: true }).waitFor()
    await region.getByText(description, { exact: true }).waitFor()
  }
  await step(1, 3, 'Guard condition · Return', 'if (!id) return null')
  assert.ok(await previous.isDisabled())
  await page.keyboard.press('ArrowRight')
  await step(2, 4, '2 calls', 'audit(id); trace(id)')
  await next.press('Enter')
  await step(3, 5, 'Return · Call to load', 'return load(id)')
  assert.ok(await next.isDisabled())
  await page.keyboard.press('ArrowDown')
  assert.equal(await code.textContent(), 'return load(id)')
  await page.keyboard.press('ArrowUp')
  await step(2, 4, '2 calls', 'audit(id); trace(id)')
  await previous.press('Space')
  assert.equal(await code.textContent(), 'if (!id) return null')
  await show.focus()
  await page.keyboard.press('End')
  await page.keyboard.press('ArrowLeft')
  await page.keyboard.press('Shift+Home')
  assert.equal(await code.textContent(), 'audit(id); trace(id)')
  await page.keyboard.press('Home')
  assert.equal(await code.textContent(), 'if (!id) return null')
  await page.keyboard.press('End')
  assert.ok(await show.evaluate(el => el === document.activeElement))
  assert.deepEqual(await page.evaluate(() => [jumps, requests]), [[], []])
  await page.keyboard.press('Enter')
  assert.deepEqual(await page.evaluate(() => jumps), [5])
})

test('dismissal, replacement, stale snapshots and unsaved edits clear the active step', async t => {
  const { page, select, toggle, region, next, code } = await setup(t)
  await select()
  await toggle.press('Space')
  await next.click()
  await page.keyboard.press('Escape')
  assert.equal(await region.count(), 0)
  assert.ok(await toggle.evaluate(el => el === document.activeElement))
  await toggle.click()
  assert.equal(await code.textContent(), 'if (!id) return null')
  await next.click()
  await select()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.click()
  await next.click()
  await select({ text: text.replace('audit', 'check'), revision: 1 })
  assert.equal(await region.count(), 0)
  await toggle.click()
  assert.equal(await code.textContent(), 'if (!id) return null')
  await next.click()
  assert.equal(await code.textContent(), 'check(id); trace(id)')
  await page.evaluate(text => render({ text }), text)
  assert.equal(await toggle.count(), 0)
  await page.evaluate(text => render({ text }), text.replace('audit', 'check'))
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await page.evaluate(() => render({ path: 'other.ts' }))
  assert.equal(await toggle.count(), 0)
  assert.deepEqual(await page.evaluate(() => jumps), [])
})

test('partial blocks and several facts on just one line have no walkthrough', async t => {
  const { page, select } = await setup(t)
  for (const input of [
    '\nfunction read() { audit(); return load() }',
    '/** ' + 'x'.repeat(810) + ' */\nfunction read() {\n  audit()\n  return load()\n}',
  ]) {
    await select({ text: input })
    assert.equal(await page.locator('#context').innerHTML(), '')
  }
})

test('bounded excerpts stay inert at narrow widths and the final step stops at twelve', async t => {
  const { page, select, region, toggle, code, show } = await setup(t)
  await page.setViewportSize({ width: 230, height: 560 })
  await page.evaluate(() => document.documentElement.style.setProperty('--glimpse-font-size', '22px'))
  const calls = Array.from({ length: 14 }, (_, index) => '  work(' + index + ')')
  await select({ text: ['','function read() {', '  log("<img src=https://invalid.example/>" + "' +
    'x'.repeat(220) + '")', ...calls, '}'].join('\n') })
  await toggle.click()
  assert.ok((await code.textContent()).includes('<img'))
  assert.match(await region.innerText(), /12-step limit/)
  assert.ok((await code.textContent()).length <= 160)
  assert.equal(await region.locator('img, a, iframe').count(), 0)
  assert.ok(await page.locator('#context').evaluate(el => el.scrollWidth <= el.clientWidth))
  await show.press('End')
  await region.getByText('Step 12 of 12').waitFor()
  assert.equal(await code.textContent(), 'work(10)')
  await show.click()
  assert.deepEqual(await page.evaluate(() => jumps), [14])
})

const consecutive = text + '\r\nfunction save(id) {\r\n  validate(id)\r\n  return store(id)\r\n}'

async function recordScrolls(page) {
  await page.evaluate(() => {
    window.scrolls = 0
    const scroll = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function (options) {
      if (this.closest('.block-walkthrough')) window.scrolls++
      return scroll.call(this, options)
    }
  })
}

test('ordinary switches collapse and a resumed mount opens at step one without focus or scroll', async t => {
  const { page, select, toggle, region, next, show, code } = await setup(t)
  const visit = (line, resume = false) => select({ text: consecutive, line, resume })
  await page.evaluate(() => {
    const editor = document.createElement('textarea')
    editor.setAttribute('aria-label', 'Editor')
    const navigation = document.createElement('button')
    navigation.textContent = 'Context navigation'
    document.body.prepend(editor, navigation)
  })
  await recordScrolls(page)
  const editor = page.getByRole('textbox', { name: 'Editor' })
  const navigation = page.getByRole('button', { name: 'Context navigation' })
  await visit(2)
  await toggle.press('Enter')
  await next.press('End')
  await editor.focus()
  await visit(7)
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  await page.evaluate(() => render({ resume: true }))
  assert.equal(await region.count(), 0)
  await page.evaluate(() => render({ resume: false }))
  await toggle.press('Enter')
  await next.press('End')
  assert.equal(await code.textContent(), 'return store(id)')
  await navigation.focus()
  const scrolls = await page.evaluate(() => window.scrolls)
  await visit(2, true)
  await page.evaluate(() => render({ resume: false }))
  assert.ok(await navigation.evaluate(el => el === document.activeElement))
  assert.equal(await page.evaluate(() => window.scrolls), scrolls)
  assert.equal(await code.textContent(), 'if (!id) return null')
  assert.match(await region.innerText(), /Step 1 of 3/)
  assert.doesNotMatch(await region.innerText(), /store|validate/)
  assert.deepEqual(await page.evaluate(() => jumps), [])
  await show.press('Enter')
  await next.press('End')
  await editor.focus()
  await visit(7, true)
  assert.ok(await editor.evaluate(el => el === document.activeElement))
  assert.equal(await code.textContent(), 'validate(id)')
  await show.press('Enter')
  assert.deepEqual(await page.evaluate(() => jumps), [3, 8])
  await page.keyboard.press('Escape')
  await page.evaluate(() => render({ resume: true }))
  assert.equal(await region.count(), 0)
  await toggle.press('Enter')
  assert.ok(await next.evaluate(el => el === document.activeElement))
  await visit(2)
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
})

test('scope loss, different files, edits and unsupported blocks end a walkthrough', async t => {
  const { page, select, toggle, region } = await setup(t)
  const visit = patch => select({ text: consecutive, ...patch })
  const workspace = { id: 'first', relativePath: 'sample.ts' }
  await visit()
  await page.evaluate(workspace => render({ workspace }), workspace)
  for (const change of [
    () => page.evaluate(workspace => render({ workspace: { ...workspace, id: 'second' } }), workspace),
    () => page.evaluate(() => render({ workspace: undefined })),
    () => visit({ path: 'other.ts', line: 7 }),
    () => visit({ revision: 1, line: 7 }),
    () => visit({ text: consecutive.replace('store', 'write'), line: 7 }),
    () => visit({ line: 1 }),
    () => visit({ text: '\nfunction empty() {}' }),
  ]) {
    await toggle.press('Enter')
    await region.waitFor()
    await change()
    assert.equal(await region.count(), 0)
    await visit()
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  }
})

async function recordLines(page) {
  await page.evaluate(() => {
    window.lines = []
    render({ onEvidenceLine: line => lines.push(line) })
  })
}

test('focused walkthrough reports step changes without jumping or flickering between controls', async t => {
  const { page, select, toggle, next, previous, show } = await setup(t)
  await select()
  await recordLines(page)
  await toggle.focus()
  assert.deepEqual(await page.evaluate(() => lines), [])
  await toggle.press('Enter')
  assert.deepEqual(await page.evaluate(() => lines), [3])
  await next.press('ArrowRight')
  await previous.focus()
  await show.press('End')
  await page.evaluate(() => render({ onEvidenceLine: line => lines.push(line) }))
  await show.press('ArrowDown')
  assert.deepEqual(await page.evaluate(() => [lines, jumps]), [[3, 4, 5], []])
  await show.press('Enter')
  assert.deepEqual(await page.evaluate(() => jumps), [5])
  await toggle.focus()
  assert.deepEqual(await page.evaluate(() => lines), [3, 4, 5, undefined])
  await previous.focus()
  await page.keyboard.press('Escape')
  assert.deepEqual(await page.evaluate(() => lines.slice(-2)), [5, undefined])
})

test('resumed steps stay quiet until focus or non-touch hover and clear on loss of scope', async t => {
  const { page, select, next, code } = await setup(t)
  await select({ text: consecutive })
  await recordLines(page)
  await select({ text: consecutive, line: 7, resume: true })
  await page.evaluate(() => render({ resume: false }))
  await code.dispatchEvent('pointermove', { pointerType: 'touch' })
  assert.deepEqual(await page.evaluate(() => lines), [])
  await code.hover()
  assert.deepEqual(await page.evaluate(() => lines), [8])
  assert.ok(await page.evaluate(() => document.activeElement === document.body))
  await page.mouse.move(319, 539)
  assert.deepEqual(await page.evaluate(() => lines), [8, undefined])
  await next.focus()
  await code.hover()
  await page.mouse.move(319, 539)
  await next.press('Space')
  assert.deepEqual(await page.evaluate(() => lines.slice(2)), [8, 9])
  await select({ text: consecutive, line: 2, resume: true })
  assert.deepEqual(await page.evaluate(() => lines.slice(-2)), [9, undefined])
  await code.hover()
  await page.evaluate(() => render({ workspace: { id: 'other', relativePath: 'sample.ts' } }))
  assert.deepEqual(await page.evaluate(() => lines.slice(-2)), [3, undefined])
  assert.deepEqual(await page.evaluate(() => [jumps, requests]), [[], []])
})

test('direct commands reveal step one and focus Next only on a fresh mount', async t => {
  const { page, select, toggle, region, next, code } = await setup(t)
  await select({ text: consecutive })
  await page.evaluate(() => {
    document.querySelector('#context').style.marginBlock = '1200px'
  })
  await recordScrolls(page)
  const start = async command => {
    await page.evaluate(command => render({ command, start: true }), command)
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true')
    assert.ok(await next.evaluate(el => el === document.activeElement))
    assert.equal(await code.textContent(), 'if (!id) return null')
    assert.ok(await region.evaluate(el => {
      const rect = el.getBoundingClientRect()
      return rect.top >= 0 && rect.bottom <= innerHeight
    }))
    assert.equal(await page.evaluate(() => scrolls), command)
  }
  await start(1)
  await page.keyboard.press('ArrowRight')
  await toggle.focus()
  await page.evaluate(() => render({ dirty: true }))
  assert.equal(await code.textContent(), 'audit(id); trace(id)')
  assert.ok(await toggle.evaluate(el => el === document.activeElement))
  await start(2)
  await page.keyboard.press('Escape')
  assert.ok(await toggle.evaluate(el => el === document.activeElement))
  await page.evaluate(() => render({ start: false }))
  await page.evaluate(() => render({ start: true }))
  assert.equal(await region.count(), 0)
  await start(3)
  await select({ text: consecutive.replace('audit', 'check'), revision: 1 })
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await page.evaluate(() => render({ start: false }))
  await select({ text: consecutive, line: 7 })
  assert.equal(await region.count(), 0)
  assert.deepEqual(await page.evaluate(() => [scrolls, jumps, requests]), [3, [], []])
})
