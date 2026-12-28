import assert from 'node:assert/strict'
import { changeNavigationChecks } from './changeNavigationChecks.mjs'

export async function diskChecks(t, page) {
  const compare = (disk, buffer, baseline) =>
    page.evaluate(props => compare(props), { path: 'session.ts', disk, buffer, baseline })
  const old = page.locator('.disk-diff .cm-deletedLine')
  const current = page.locator('.disk-diff .cm-changedLine')
  await t.test('disk comparison is read-only, labeled, wrapped and keyboard expandable', async () => {
    await page.setViewportSize({ width: 320, height: 640 })
    const prefix = Array.from({ length: 40 }, (_, i) => 'line ' + i + '\r\n').join('')
    const disk = prefix + 'const a = "<script>🌿' + 'w'.repeat(90) + '"'
    const buffer = prefix + 'const a = "🍂' + 'w'.repeat(90) + '"'
    await compare(disk, buffer)
    assert.match(await old.innerText(), /<script>🌿/)
    assert.match(await current.innerText(), /🍂/)
    assert.equal(await page.locator('.cm-chunkButtons').count(), 0)
    assert.match(await old.evaluate(el => getComputedStyle(el, '::before').content), /−/)
    assert.match(await current.evaluate(el => getComputedStyle(el, '::before').content), /\+/)
    assert.equal(await page.evaluate(() => diff.scrollDOM.scrollWidth <= diff.scrollDOM.clientWidth + 1), true)
    const content = page.getByLabel(/Read-only comparison/)
    await content.focus()
    await page.keyboard.type('x')
    await page.keyboard.press('Backspace')
    assert.deepEqual(await page.evaluate(() => {
      diff.dispatch({ changes: { from: 0, insert: 'x' } })
      return [diff.state.readOnly, diff.contentDOM.isContentEditable, diff.state.doc.toString()]
    }), [true, false, buffer.replaceAll('\r\n', '\n')])
    const collapsed = page.getByRole('button', { name: /unchanged lines/ })
    await collapsed.focus()
    await page.keyboard.press('Enter')
    assert.equal(await collapsed.count(), 0)
    assert.equal(await page.evaluate(() => document.activeElement === diff.contentDOM), true)
    const color = await current.evaluate(el => getComputedStyle(el).backgroundColor)
    await page.evaluate(() => document.documentElement.dataset.theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light')
    assert.notEqual(await current.evaluate(el => getComputedStyle(el).backgroundColor), color)
  })
  await t.test('disk comparison refreshes, distinguishes line endings and cleans up', async () => {
    await page.evaluate(() => window.previous = diff)
    await compare('a\rb\r\n', 'a\nb\n')
    assert.equal(await page.evaluate(() => previous.destroyed && !previous.dom.isConnected), true)
    assert.match(await old.allTextContents().then(lines => lines.join('')), /⟨CR⟩b⟨CRLF⟩/)
    assert.match(await current.first().innerText(), /⟨LF⟩/)
    await compare('a\n', 'a')
    assert.match(await old.first().innerText(), /⟨LF⟩/)
    await compare('', 'inserted')
    assert.equal(await current.innerText(), 'inserted')
    await compare('deleted', '')
    assert.equal(await old.innerText(), 'deleted')
    await page.evaluate(() => { window.previous = diff; compare(null) })
    assert.equal(await page.evaluate(() => previous.destroyed && !previous.dom.isConnected), true)
  })
  await t.test('disk comparison limits pathological inputs before mounting', async () => {
    await compare('header\n' + 'old\n'.repeat(2100), 'header\n')
    assert.equal(await page.getByText(/single change spans/).count(), 1)
    await compare('header\n' + 'same\n'.repeat(2100), 'new\n' + 'same\n'.repeat(2100))
    assert.equal(await current.first().innerText(), 'new')
    for (const text of ['a'.repeat(10001), '\n'.repeat(10000), ('a'.repeat(100) + '\n').repeat(3000)]) {
      await compare('', text)
      assert.equal(await page.locator('.disk-diff').count(), 0)
      assert.equal(await page.getByText(/Too large for inline comparison/).count(), 1)
    }
  })
  await t.test('checkpoint comparison relabels the same read-only diff including accessible minus cues', async () => {
    const saved = '🌿\r\ne\u0301\rthird\n'
    const buffer = '🍂\nsecond\nthird\n'
    await compare(saved, buffer)
    const legend = page.locator('.disk-old')
    const cue = () => old.first().evaluate(el => getComputedStyle(el, '::before').content)
    assert.equal(await legend.innerText(), '− On disk')
    assert.match(await cue(), /On disk/)
    await compare(saved, buffer, 'checkpoint')
    const region = page.getByRole('region', { name: 'Read-only checkpoint differences' })
    assert.equal(await legend.innerText(), '− Checkpoint')
    assert.match(await cue(), /Checkpoint/)
    assert.doesNotMatch(await region.innerText(), /on disk/i)
    assert.match((await old.allTextContents()).join(''), /🌿⟨CRLF⟩e\u0301⟨CR⟩/)
    const content = region.getByLabel(/Minus lines are in the checkpoint. Plus lines are in the editor/)
    assert.equal(await content.getAttribute('aria-readonly'), 'true')
    await content.focus()
    await page.keyboard.insertText('x')
    await page.keyboard.press('Backspace')
    assert.deepEqual(await page.evaluate(() => {
      diff.dispatch({ changes: { from: 0, insert: 'x' } })
      return [diff.state.readOnly, diff.contentDOM.isContentEditable, diff.state.doc.toString()]
    }), [true, false, buffer.replaceAll('\n', '⟨LF⟩\n')])
    await compare(saved, buffer, 'disk')
    assert.equal(await legend.innerText(), '− On disk')
    assert.match(await cue(), /On disk/)
    assert.equal(await page.getByLabel(/Minus lines are on disk/).count(), 1)
  })

  await t.test('recovery drafts replace checkpoint labels and remain read-only with mixed endings', async () => {
    const draft = '🌿\r\nsecond\rthird\n'
    const buffer = '🍂\nsecond\nthird\n'
    await compare(draft, buffer, 'checkpoint')
    await compare(draft, buffer, 'recovery')
    const region = page.getByRole('region', { name: 'Read-only recovery draft differences' })
    assert.equal(await region.locator('.disk-old').innerText(), '− Recovery draft')
    assert.equal(await region.locator('.disk-new').innerText(), '+ In editor')
    assert.doesNotMatch(await region.innerText(), /checkpoint|on disk/i)
    assert.match(await old.first().evaluate(el => getComputedStyle(el, '::before').content), /Recovery draft/)
    assert.match((await old.allTextContents()).join(''), /🌿⟨CRLF⟩second⟨CR⟩/)
    const content = region.getByLabel('Read-only comparison. Minus lines are in the recovery draft. Plus lines are in the editor.')
    assert.equal(await content.getAttribute('aria-readonly'), 'true')
    assert.equal(await region.locator('.cm-chunkButtons').count(), 0)
    await content.focus()
    await page.keyboard.insertText('x')
    await page.keyboard.press('Backspace')
    assert.deepEqual(await page.evaluate(() => {
      diff.dispatch({ changes: { from: 0, insert: 'x' } })
      return [diff.state.readOnly, diff.contentDOM.isContentEditable, diff.state.doc.toString()]
    }), [true, false, buffer.replaceAll('\n', '⟨LF⟩\n')])
    await compare(draft, buffer)
    assert.equal(await region.count(), 0)
    assert.equal(await page.getByLabel(/Minus lines are on disk/).count(), 1)
  })

  await t.test('empty, identical and oversized checkpoint and recovery states identify the correct baseline', async () => {
    const status = page.getByRole('status')
    for (const [baseline, name] of [['checkpoint', 'checkpoint'], ['recovery', 'recovery draft']]) {
      await compare('', '🌿', baseline)
      assert.equal(await current.innerText(), '🌿')
      await compare('🌿', '', baseline)
      assert.equal(await old.innerText(), '🌿')
      for (const text of ['', 'a\r\n🌿\rthird\n']) {
        await compare(text, text, baseline)
        assert.equal(await status.innerText(), 'The current buffer matches the ' + name + '.')
        await compare(text, text)
        assert.equal(await status.innerText(), 'The current buffer matches the file on disk.')
      }
      for (const text of ['a'.repeat(300001), '\n'.repeat(10000), 'a'.repeat(10001), 'old\n'.repeat(2100)]) {
        await compare(text, '', baseline)
        assert.equal(await page.locator('.disk-diff').count(), 0)
        assert.match(await status.innerText(), new RegExp('Too large for inline comparison.*' + name))
        assert.doesNotMatch(await status.innerText(), /on disk/i)
      }
    }
  })
  await changeNavigationChecks(t, page, compare)
}
