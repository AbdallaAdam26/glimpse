import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { mount } from './intelligence-fixture.mjs'

const session = await readFile(new URL('../../../tests/fixtures/reader/session.ts', import.meta.url), 'utf8')

async function setup(t) {
  const page = await mount(t)
  const select = (text, line = 2, path = 'check.js', revision = 0) =>
    page.evaluate(input => window.select(input), { text, line, path, revision, walkthrough: true })
  const toggle = page.getByRole('button', { name: 'Walkthrough', exact: true })
  const region = page.getByRole('region', { name: 'Walkthrough' })
  const status = region.getByRole('status')
  const insight = status.locator('.walkthrough-insight')
  return { page, select, toggle, region, status, insight }
}

test('Atlas final return explains equality once, updates after edits and keeps keyboard navigation', async t => {
  const { page, select, toggle, region, status, insight } = await setup(t)
  await page.setViewportSize({ width: 220, height: 540 })
  for (const [revision, operator] of ['>', '>='].entries()) {
    const source = session.replace('expiry > now', 'expiry ' + operator + ' now')
    await select(source, 6, 'session.ts', revision)
    assert.equal(await region.count(), 0)
    await toggle.press('Enter')
    await page.keyboard.press('End')
    assert.equal(await status.locator('code').innerText(), 'return expiry ' + operator + ' now')
    assert.deepEqual(await insight.allTextContents(), [revision ? 'The check includes equality.' : 'The check excludes equality.'])
    assert.doesNotMatch(await status.innerText(), /Returns expiry/)
    assert.ok(await region.evaluate(el => el.scrollWidth <= el.clientWidth))
    await page.keyboard.press('ArrowLeft')
    assert.doesNotMatch(await status.innerText(), /equality/)
    await page.keyboard.press('End')
    await page.keyboard.press('Tab')
    await page.keyboard.press('Enter')
    assert.deepEqual(await page.evaluate(() => jumps), Array(revision + 1).fill(12))
  }
  await page.evaluate(text => render({ text }), session)
  assert.equal(await toggle.count(), 0)
  assert.deepEqual(await page.evaluate(() => requests), [])
})

test('only complete unambiguous ordered JS returns with a verified fallback explain equality', async t => {
  const { page, select, toggle, status } = await setup(t)
  async function last(statement, guard = 'if (!ready) return false') {
    await select(['', 'function check(x, ready) {', '  ' + guard, '  ' + statement, '}'].join('\n'))
    await toggle.press('Enter')
    await page.keyboard.press('End')
    return status.innerText()
  }
  assert.match(await last('return x<10;'), /excludes equality/)
  assert.match(await last('return 0 <= x'), /includes equality/)
  for (const expression of ['x === 1', 'x > false', 'x > null', 'x > "1"', 'x > 9007199254740992',
    'x > ready.value', 'x > get()', 'x + 1 > 2', 'x < 1 < 2', 'x > 1 && ready', 'x > 1 // note']) {
    assert.doesNotMatch(await last('return ' + expression), /equality/, expression)
  }
  assert.doesNotMatch(await last('return x > 1', 'log(x)'), /equality/)
  assert.doesNotMatch(await last('log(x); return x > 1'), /equality/)
  assert.doesNotMatch(await last('return x > 1 // ' + 'x'.repeat(200)), /equality/)
  await select('\ndef check(x):\n    if not x: return False\n    return x > 1', 2, 'check.py')
  await toggle.press('Enter')
  await page.keyboard.press('End')
  assert.doesNotMatch(await status.innerText(), /equality/)
})

test('mismatched fallback evidence stays silent and higher priority insights keep their slot', async t => {
  const { page, select, toggle, insight, status } = await setup(t)
  await page.evaluate(() => {
    const draw = window.render
    window.render = patch => {
      const block = patch.block
      if (block?.branchFlow) {
        const { fallback } = block.branchFlow
        if (window.change === 'line') fallback.line--
        if (window.change === 'label') fallback.label = 'return expiry >= now'
        if (window.change === 'partial') block.partial = true
        if (window.change === 'strength' || window.change === 'tradeoff') {
          block.insights.push({ line: fallback.line, text: 'Fixture ' + window.change, kind: window.change })
        }
      }
      draw(patch)
    }
  })
  for (const change of ['line', 'label', 'strength', 'tradeoff', 'partial']) {
    await page.evaluate(value => { window.change = value }, change)
    await select(session, 6, 'session.ts')
    if (change === 'partial') {
      assert.equal(await toggle.count(), 0)
      continue
    }
    await toggle.press('Enter')
    await page.keyboard.press('End')
    assert.doesNotMatch(await status.innerText(), /equality/)
    if (change === 'strength' || change === 'tradeoff') {
      assert.deepEqual(await insight.allTextContents(), ['Fixture ' + change])
    }
  }
})
