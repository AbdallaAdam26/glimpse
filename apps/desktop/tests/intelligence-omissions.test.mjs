import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { mount } from './intelligence-fixture.mjs'

const { outputFiles } = await build({
  bundle: true, write: false, outdir: 'memory', jsx: 'automatic',
  stdin: { resolveDir: import.meta.dirname, loader: 'tsx', contents: `
    import { createRoot } from 'react-dom/client'
    import { flushSync } from 'react-dom'
    import { attachmentRange } from '../src/editor/attachmentRange'
    import { contextSource } from '../src/editor/contextExcerpts'
    import { contextOmissions } from '../src/editor/contextOmissions'
    import { ContextOmissions } from '../src/intelligence/ContextOmissions'
    import '../src/context/preview/preview.css'

    const root = createRoot(document.querySelector('#context'))
    window.show = (primary, text) => {
      const combined = contextSource(primary, text ? [{
        request: { relativePath: 'extra.ts' }, text, range: attachmentRange(text, 1, 2),
      }] : [])
      window.historySets = []
      function draw(omitted) {
        const preview = contextOmissions(combined, omitted)
        window.preview = preview.source
        historySets.push(omitted)
        flushSync(() => root.render(<ContextOmissions lines={preview.lines} omitted={omitted} change={draw} />))
      }
      draw(new Set())
    }
  ` },
})

test('no flags leave no controls, including after a selection change', async t => {
  const page = await mount(t, outputFiles)
  await page.evaluate(() => show('const password = "example-only"'))
  assert.equal(await page.getByRole('checkbox').count(), 1)
  const source = 'const password = config.value\nconst apiKey = ""'
  await page.evaluate(text => show(text), source)
  assert.equal(await page.locator('#context').innerHTML(), '')
  assert.equal(await page.evaluate(() => preview), source)
})

test('keyboard omissions use combined preview lines, preserve other selections and never expose values', async t => {
  const page = await mount(t, outputFiles)
  const primary = 'start\r\nconst password = "fixture-only"\r\nend'
  const attachment = 'const api_key = "attachment-only"\rnext'
  const combined = primary + '\n\n' + attachment
  await page.evaluate(([a, b]) => show(a, b), [primary, attachment])
  const group = page.getByRole('group', { name: 'Omit from copy' })
  const first = group.getByRole('checkbox', { name: 'Omit preview line 2', exact: true })
  const second = group.getByRole('checkbox', { name: 'Omit preview line 5', exact: true })
  assert.equal(await page.evaluate(() => preview), combined)
  assert.deepEqual(await group.locator('label').allTextContents(), ['Preview line 2', 'Preview line 5'])
  assert.doesNotMatch(await group.innerHTML(), /fixture-only|attachment-only|password|api_key|extra.ts/)
  const hint = await group.innerText()
  assert.match(hint, /preview and copy only/)
  assert.match(hint, /credential value starts on a separate line, that line is omitted too/)
  assert.match(hint, /Local checks may miss sensitive text, including on later lines/)
  assert.equal(await first.isChecked(), false)
  assert.equal(await second.isChecked(), false)
  await page.keyboard.press('Tab')
  assert.ok(await first.evaluate(el => document.activeElement === el))
  await page.keyboard.press('Space')
  assert.equal(await first.isChecked(), true)
  assert.equal(await page.evaluate(() => preview), 'start\r\n[omitted]\r\nend\n\n' + attachment)
  await page.keyboard.press('Tab')
  assert.ok(await second.evaluate(el => document.activeElement === el))
  await page.keyboard.press('Space')
  assert.equal(await page.evaluate(() => preview), 'start\r\n[omitted]\r\nend\n\n[omitted]\rnext')
  await group.getByText('Preview line 2', { exact: true }).click()
  assert.equal(await first.isChecked(), false)
  assert.equal(await second.isChecked(), true)
  assert.equal(await page.evaluate(() => preview), primary + '\n\n[omitted]\rnext')
  assert.deepEqual(await page.evaluate(() => historySets.map(set => [...set])), [[], [2], [2, 5], [5]])
})

test('the bounded flag list wraps at narrow widths with enlarged text', async t => {
  const page = await mount(t, outputFiles)
  await page.setViewportSize({ width: 240, height: 540 })
  await page.evaluate(() => {
    document.querySelector('#context').style.fontSize = '22px'
    show(Array.from({ length: 12 }, () => 'password = "fixture-only"').join('\n'))
  })
  assert.equal(await page.getByRole('checkbox').count(), 10)
  assert.ok(await page.locator('#context').evaluate(el => el.scrollWidth <= el.clientWidth))
})
