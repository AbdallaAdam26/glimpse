import assert from 'node:assert/strict'
import test from 'node:test'
import selection from '../src-tauri/tests/fixtures/selection.json' with { type: 'json' }
import { mountWithClock } from './intelligence-fixture.mjs'

const { answer, firstLine, source } = selection
const text = ('const prefix = 1;\n\n\n' + source).replaceAll('\n', '\r\n')

async function open(t) {
  const page = await mountWithClock(t)
  await page.evaluate(input => select(input), { text, line: firstLine, revision: answer.revision, enabled: true })
  await page.clock.runFor(400)
  const { requestId, ...range } = await page.evaluate(() => requests[0].target)
  assert.deepEqual(range, { from: answer.from, to: answer.to, revision: answer.revision })
  await page.evaluate(value => requests[0].finish(JSON.stringify(value)), { ...answer, requestId })
  const heading = page.getByText('Provider explanation', { exact: true })
  await heading.press('Enter')
  const provider = page.locator('details').filter({ has: heading })
  const summary = provider.getByRole('button', { name: answer.behavior.text })
  return { page, heading, provider, summary, preview: provider.locator('.explanation-evidence') }
}

test('injected evidence previews the cited local line on focus and hover and jumps only on activation', async t => {
  const { page, provider, summary, preview } = await open(t)
  assert.equal(await preview.count(), 0)
  await summary.focus()
  assert.equal(await preview.count(), 1)
  assert.equal(await preview.locator('small').textContent(), 'L6')
  assert.equal(await preview.locator('code').textContent(), 'return name.trim();')
  await page.keyboard.press('Escape')
  assert.equal(await preview.count(), 0)
  assert.ok(await summary.evaluate(el => el === document.activeElement))
  await provider.getByText('Strengths', { exact: true }).press('Enter')
  const strength = provider.getByRole('button', { name: /^Strength / })
  await strength.hover()
  assert.equal(await preview.locator('small').textContent(), 'L5')
  assert.equal(await preview.locator('code').textContent(), 'if (!name) return "🌱";')
  await page.mouse.move(319, 539)
  assert.equal(await preview.count(), 0)
  assert.deepEqual(await page.evaluate(() => jumps), [])
  await strength.click()
  await provider.getByText('Trade-offs', { exact: true }).press('Space')
  const tradeoff = provider.getByRole('button', { name: /^Trade-off / })
  await tradeoff.focus()
  assert.equal(await preview.locator('code').textContent(), 'return name.trim();')
  await tradeoff.blur()
  assert.equal(await preview.count(), 0)
  await tradeoff.press('Enter')
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[5, 6], 1])
})

test('narrow local and provider prose resize live without changing focus, evidence or controls', async t => {
  const { page, provider, summary } = await open(t)
  await page.setViewportSize({ width: 224, height: 540 })
  await provider.getByText('Strengths', { exact: true }).press('Enter')
  await provider.getByText('Trade-offs', { exact: true }).press('Enter')
  const local = page.getByRole('group', { name: 'Local parser evidence' })
  const panel = page.locator('.block-explanation')
  const sizes = selector => panel.locator(selector).evaluateAll(nodes => nodes.map(node => getComputedStyle(node).fontSize))
  assert.equal(await provider.locator('[data-insight]').count(), 3)
  for (const button of [local.getByRole('button').first(), summary]) {
    await button.focus()
    const code = panel.locator('.explanation-evidence code')
    const excerpt = await code.innerText()
    const fixed = 'button, summary, small, code'
    const baseline = await sizes(fixed)
    for (const size of ['', '20px', '12px', '17px']) {
      await page.evaluate(value => document.documentElement.style.setProperty('--glimpse-explanation-size', value), size)
      await page.clock.runFor(500)
      assert.deepEqual([...new Set(await sizes('[data-insight]'))], [size || '13px'])
      assert.deepEqual(await sizes(fixed), baseline)
      assert.equal(await code.innerText(), excerpt)
      assert.ok(await button.evaluate(el => el === document.activeElement))
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth))
    }
  }
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[], 1])
})

test('provider rows follow live explanation colors and retain keyboard jumps without another request', async t => {
  const { page, provider, heading } = await open(t)
  await provider.getByText('Strengths', { exact: true }).press('Enter')
  await provider.getByText('Trade-offs', { exact: true }).press('Space')
  const row = (label, claim, line) => provider.getByRole('button', {
    name: `${label} · ${claim.text} · line ${line}`, exact: true,
  })
  const rows = [
    row('Block summary', answer.behavior, 6),
    row('Strength', answer.strengths[0], 5),
    row('Trade-off', answer.tradeoffs[0], 6),
  ]
  async function colors(palette) {
    await page.evaluate(values => {
      for (const [name, color] of Object.entries(values)) document.documentElement.style.setProperty(name, color)
    }, palette)
    return Promise.all(rows.map(button => button.locator('span').evaluate(el => getComputedStyle(el).color)))
  }
  const initial = {
    '--explanation': 'rgb(211, 212, 255)',
    '--strength': 'rgb(123, 234, 145)',
    '--tradeoff': 'rgb(255, 187, 135)',
  }
  const updated = {
    '--explanation': 'rgb(161, 221, 243)',
    '--strength': 'rgb(182, 233, 125)',
    '--tradeoff': 'rgb(244, 141, 163)',
  }
  const before = await colors(initial)
  await heading.press('Tab')
  const after = await colors(updated)
  assert.deepEqual(await page.evaluate(() => jumps), [])
  for (const [index, button] of rows.entries()) {
    if (index > 0) {
      await page.keyboard.press('Tab')
      await page.keyboard.press('Tab')
    }
    assert.ok(await button.evaluate(el => el === document.activeElement))
    await page.keyboard.press('Enter')
  }
  await page.clock.runFor(800)
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[6, 5, 6], 1])
  assert.deepEqual(before, Object.values(initial))
  assert.deepEqual(after, Object.values(updated))
})

test('closing, replacing the resolver and editing clear provider previews', async t => {
  const { page, heading, summary, preview } = await open(t)
  await summary.focus()
  await preview.waitFor()
  await heading.press('Enter')
  await heading.press('Enter')
  assert.equal(await preview.count(), 0)
  await summary.focus()
  await preview.waitFor()
  await page.evaluate(answer => render({
    resolve: async target => JSON.stringify({ ...answer, requestId: target.requestId }),
  }), answer)
  await page.clock.runFor(400)
  await heading.waitFor()
  assert.equal(await page.locator('.explanation-evidence').count(), 0)
  await heading.press('Enter')
  assert.equal(await preview.count(), 0)
  await summary.focus()
  await preview.waitFor()
  await page.evaluate(text => render({ text: text.replace('trim', 'test') }), text)
  assert.equal(await heading.count(), 0)
  assert.equal(await page.locator('.explanation-evidence').count(), 0)
  assert.doesNotMatch(await page.locator('#context').textContent(), /return name\.trim\(\);/)
})

test('only the latest local or provider preview survives overlapping hover and focus', async t => {
  const { page, summary, preview } = await open(t)
  const local = page.getByRole('group', { name: 'Local parser evidence' })
  await summary.focus()
  await preview.waitFor()
  await local.getByRole('button').first().hover()
  assert.equal(await preview.count(), 0)
  assert.equal(await local.locator('.explanation-evidence').count(), 1)
  assert.equal(await local.locator('mark').count(), 0)
  await summary.blur()
  assert.equal(await local.locator('.explanation-evidence').count(), 1)
  await summary.focus()
  await page.mouse.move(319, 539)
  assert.equal(await preview.count(), 1)
  assert.equal(await page.locator('.explanation-evidence').count(), 1)
  await page.evaluate(() => render({ workspace: { id: 'changed', relativePath: 'sample.ts' } }))
  assert.equal(await page.locator('.explanation-evidence').count(), 0)
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[], 1])
})

test('multiline provider focus and hover preview and jump to the first meaningful cited lines', async t => {
  const page = await mountWithClock(t)
  const prefix = 'const marker = "🌱";\n\n'
  const block = 'function read(x) {\n  \n  if (!x) {\n    return "🌿";\n  }\u200b\n\n  return x.trim();\n}'
  await page.evaluate(text => select({ text, line: 3, enabled: true }), (prefix + block).replaceAll('\n', '\r\n'))
  await page.clock.runFor(400)
  const target = await page.evaluate(() => requests[0].target)
  assert.equal(target.from, prefix.length)
  assert.equal(target.to, prefix.length + block.length)
  const at = part => prefix.length + block.indexOf(part)
  await page.evaluate(reply => requests[0].finish(JSON.stringify(reply)), {
    ...target,
    behavior: { text: 'Trims the supplied value.', from: at('  }'), to: target.to },
    strengths: [{ text: 'Checks for missing input.', from: at('{'), to: at('  }') }],
    tradeoffs: [],
  })
  await page.getByText('Provider explanation').press('Enter')
  const summary = page.getByRole('button', { name: /Trims the supplied value/ })
  const preview = page.locator('.explanation-evidence')
  await summary.focus()
  assert.equal(await summary.locator('small').textContent(), 'L9')
  assert.deepEqual(await preview.locator('mark').allTextContents(), ['return x.trim();'])
  assert.equal(await preview.locator('code').textContent(), 'return x.trim();')
  await summary.press('Enter')
  const provider = page.locator('details').filter({ has: summary })
  await provider.getByText('Strengths', { exact: true }).press('Enter')
  const strength = provider.getByRole('button', { name: /Checks for missing input/ })
  await strength.hover()
  assert.equal(await preview.locator('small').textContent(), 'L5')
  assert.equal(await preview.locator('code').textContent(), 'if (!x) {')
  assert.deepEqual(await preview.locator('mark').allTextContents(), ['if (!x) {'])
  assert.deepEqual(await page.evaluate(() => jumps), [9])
  await strength.click()
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[9, 5], 1])
})

test('provider line reporting clears on dismissal and resolver replacement without another request', async t => {
  const { page, heading, summary, preview } = await open(t)
  await page.evaluate(() => {
    window.lines = []
    render({ onEvidenceLine: line => lines.push(line) })
  })
  await summary.hover()
  assert.deepEqual(await page.evaluate(() => lines), [6])
  await heading.press('Enter')
  await preview.waitFor({ state: 'detached' })
  assert.deepEqual(await page.evaluate(() => lines), [6, undefined])
  await heading.press('Enter')
  await summary.focus()
  await page.evaluate(() => render({ resolve: undefined }))
  await page.clock.runFor(500)
  assert.deepEqual(await page.evaluate(() => [lines, jumps, requests.length]), [[6, undefined, 6, undefined], [], 1])
})

async function longCitation(t, shared) {
  const page = await mountWithClock(t)
  const prefix = 'const marker = "🍃";\n'
  const padding = '🌿'.repeat(121)
  const block = 'function read(x) {\n  before("' + padding + '");  取得(x); after("' + padding + '");\n}'
  const text = (prefix + block).replaceAll('\n', '\r\n')
  await page.evaluate(text => select({ text, line: 2, enabled: true }), text)
  await page.clock.runFor(400)
  const target = await page.evaluate(() => requests[0].target)
  const at = part => prefix.length + block.indexOf(part)
  await page.evaluate(reply => requests[0].finish(JSON.stringify(reply)), {
    ...target,
    behavior: { text: 'Reads the value.', from: at(');  '), to: at('取得') + 2 },
    strengths: shared ? [{ text: 'Runs setup.', from: at('before'), to: at('before') + 6 }] : [],
    tradeoffs: shared ? [
      { text: 'Includes trailing work.', from: at('after'), to: target.to },
      { text: 'Repeats a leaf.', from: at(padding) + 80, to: at(padding) + 82 },
    ] : [],
  })
  const heading = page.getByText('Provider explanation', { exact: true })
  await heading.press('Enter')
  const provider = page.locator('details').filter({ has: heading })
  const summary = provider.getByRole('button', { name: /Reads the value/ })
  return { page, text, provider, summary, code: provider.locator('.explanation-evidence code') }
}

test('a late UTF-16 citation previews its token and disappears on stale text', async t => {
  const { page, text, summary, code } = await longCitation(t, false)
  await summary.focus()
  const excerpt = await code.textContent()
  assert.match(excerpt, /^….*取得\(x\).*…$/u)
  assert.doesNotMatch(excerpt, /before|[\uD800-\uDFFF]/u)
  assert.ok(excerpt.length <= 160)
  assert.deepEqual(await code.locator('mark').allTextContents(), [');  取得'])
  await summary.press('Enter')
  await page.evaluate(text => render({ text }), text.replace('取得', '変更'))
  assert.equal(await page.locator('.explanation-evidence').count(), 0)
  assert.equal(await summary.count(), 0)
  await page.clock.runFor(500)
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[3], 1])
})

test('a clipped citation excludes synthetic ellipses and marks the correct repeated emoji', async t => {
  const { provider, code } = await longCitation(t, true)
  await provider.getByText('Trade-offs', { exact: true }).press('Enter')
  await provider.getByRole('button', { name: /Includes trailing work/ }).focus()
  const excerpt = await code.textContent()
  assert.match(excerpt, /^….*after\("🌿+…$/u)
  assert.deepEqual(await code.locator('mark').allTextContents(), [excerpt.slice(excerpt.indexOf('after'), -1)])
  await provider.getByRole('button', { name: /Repeats a leaf/ }).hover()
  assert.match(await code.textContent(), /^…🌿+…$/u)
  assert.deepEqual(await code.locator('mark').allTextContents(), ['🌿'])
  assert.equal(await code.locator('mark').evaluate(el => el.previousSibling.textContent), '…' + '🌿'.repeat(12))
})

for (const separator of ['\u2028', '\u2029']) {
  test('provider lines containing U+' + separator.codePointAt(0).toString(16) + ' stay visible without marks', async t => {
    const page = await mountWithClock(t)
    const text = '\nfunction read() {\n  return JSON.parse("a' + separator + 'b")\n}'
    await page.evaluate(text => select({ text, line: 2, enabled: true }), text)
    await page.clock.runFor(400)
    await page.evaluate(() => answer(0, 'Reads the fixture.'))
    await page.getByText('Provider explanation').press('Enter')
    await page.getByRole('button', { name: /Reads the fixture/ }).focus()
    const code = page.locator('.explanation-evidence code')
    assert.equal(await code.textContent(), 'return JSON.parse("a b")')
    assert.equal(await code.locator('mark').count(), 0)
  })
}

test('literal ellipses stay cited at visible boundaries after trimming and surrogate-safe clipping', async t => {
  const page = await mountWithClock(t)
  const padding = '🌿'.repeat(121)
  const lines = ['  Loading…  ', '\t…Ready\t', padding + 'a…Loading…' + padding]
  const block = ['function message() {', '  const value = `', ...lines, '`', '  return value', '}'].join('\n')
  await page.evaluate(text => select({ text, line: 2, enabled: true }), '\r\n' + block.replaceAll('\n', '\r\n'))
  await page.clock.runFor(400)
  const target = await page.evaluate(() => requests[0].target)
  function claim(text, token) {
    const from = target.from + block.indexOf(token)
    return { text, from, to: from + token.length }
  }
  await page.evaluate(reply => requests[0].finish(JSON.stringify(reply)), {
    ...target, behavior: claim('Trailing dots.', lines[0]),
    strengths: [claim('Leading dots.', lines[1]), claim('Clipped text.', '…Loading…')],
    tradeoffs: [],
  })
  await page.getByText('Provider explanation').press('Enter')
  const code = page.locator('.explanation-evidence code')
  const mark = code.locator('mark')
  await page.getByRole('button', { name: /Trailing dots/ }).focus()
  assert.equal(await code.textContent(), 'Loading…')
  assert.deepEqual(await mark.allTextContents(), ['Loading…'])
  await page.getByText('Strengths', { exact: true }).last().press('Enter')
  await page.getByRole('button', { name: /Leading dots/ }).hover()
  assert.equal(await code.textContent(), '…Ready')
  assert.deepEqual(await mark.allTextContents(), ['…Ready'])
  await page.getByRole('button', { name: /Clipped text/ }).focus()
  assert.deepEqual(await mark.allTextContents(), ['…Loading…'])
  const excerpt = await code.textContent()
  assert.match(excerpt, /^…🌿+a…Loading…🌿+…$/u)
  assert.ok(excerpt.isWellFormed() && excerpt.length <= 160)
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[], 1])
})

test('two provider claims on one long line preview their own citations by focus and hover', async t => {
  const { page, provider, summary, code } = await longCitation(t, true)
  await provider.getByText('Strengths', { exact: true }).press('Enter')
  const strength = provider.getByRole('button', { name: /Runs setup.*line 3/ })
  await page.keyboard.press('Shift+Tab')
  assert.ok(await summary.evaluate(el => el === document.activeElement))
  assert.match(await code.textContent(), /取得\(x\)/)
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  assert.ok(await strength.evaluate(el => el === document.activeElement))
  assert.match(await code.textContent(), /^before\(/)
  assert.doesNotMatch(await code.textContent(), /取得/)
  await summary.hover()
  assert.match(await code.textContent(), /取得\(x\)/)
  await strength.hover()
  assert.match(await code.textContent(), /^before\(/)
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[], 1])
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  assert.equal(await code.count(), 0)
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[3], 1])
})

test('exact offsets mark only the cited duplicate call and render emoji and markup as text', async t => {
  const page = await mountWithClock(t)
  const token = '👩‍💻<img src=x>'
  const call = 'log("' + token + '")'
  const line = call + '; ' + call + ';'
  const block = 'function show() {\n  ' + line + '\n}'
  await page.evaluate(text => select({ text, line: 2, enabled: true }), '\r\n' + block.replaceAll('\n', '\r\n'))
  await page.clock.runFor(400)
  const target = await page.evaluate(() => requests[0].target)
  const from = target.from + block.lastIndexOf(call)
  const first = target.from + block.indexOf(token)
  await page.evaluate(reply => requests[0].finish(JSON.stringify(reply)), {
    ...target,
    behavior: { text: 'Repeats the call.', from, to: from + call.length },
    strengths: [{ text: 'Includes a marker.', from: first, to: first + token.length }],
    tradeoffs: [],
  })
  await page.getByText('Provider explanation').press('Enter')
  const summary = page.getByRole('button', { name: /Repeats the call/ })
  const code = page.locator('.explanation-evidence code')
  await summary.focus()
  assert.equal(await code.textContent(), line)
  assert.deepEqual(await code.locator('mark').allTextContents(), [call])
  assert.equal(await code.locator('mark').evaluate(el => el.previousSibling.textContent), call + '; ')
  await page.getByText('Strengths', { exact: true }).last().press('Enter')
  await page.getByRole('button', { name: /Includes a marker/ }).hover()
  assert.deepEqual(await code.locator('mark').allTextContents(), [token])
  assert.equal(await code.locator('mark').evaluate(el => el.previousSibling.textContent), 'log("')
  assert.equal(await code.textContent(), line)
  assert.equal(await page.locator('img').count(), 0)
  await page.keyboard.press('Escape')
  assert.equal(await code.count(), 0)
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[], 1])
})
