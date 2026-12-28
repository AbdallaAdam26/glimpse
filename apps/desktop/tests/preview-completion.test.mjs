import assert from 'node:assert/strict'
import test from 'node:test'
import { launch } from './fixture.mjs'

const functions = Array.from({ length: 200 }, (_, i) => [
  'function fn' + String(i).padStart(3, '0') + '(x) {', '  x++', '  x++', '  x += 3', '  x++', '  return x', '}',
].join('\n')).join('\n')

async function openPartial(t, reveal) {
  const app = await launch(t, 'function warmup() {}', 980, { defaultLevel: 3, fontSize: 14, blockSummaries: false })
  const { page, key } = app
  await page.evaluate(async ({ text, reveal }) => {
    const modules = performance.getEntriesByType('resource').map(entry => entry.name)
    const load = name => import(modules.find(url => url.includes('@codemirror_' + name + '.js')))
    const { EditorView } = await load('view')
    const { foldedRanges, syntaxTree } = await load('language')
    const previous = document.querySelector('.cm-content')
    window.next = { path: '/tmp/many.js', text }
    const now = Date.now
    const start = now()
    let ticks = 0
    Date.now = () => start + Math.floor(ticks++ / 24)
    const observer = new MutationObserver(() => {
      const content = document.querySelector('.cm-content')
      if (!content || content === previous) return
      observer.disconnect()
      Date.now = now
      const view = EditorView.findFromDOM(content)
      window.progress = () => {
        const { state } = view
        return { parsed: syntaxTree(state).length, folds: foldedRanges(state).size }
      }
      window.foldLines = () => {
        const lines = []
        const { state } = view
        for (const fold = foldedRanges(state).iter(); fold.value; fold.next()) {
          lines.push(state.doc.lineAt(fold.from).number)
        }
        return lines
      }
      window.initial = window.progress()
      if (reveal) content.querySelector('.glimpse-fold')?.click()
      window.afterOpen = window.progress()
    })
    observer.observe(document.body, { childList: true, subtree: true })
  }, { text: functions, reveal })
  await key('Control+o')
  await page.waitForFunction(() => !!window.afterOpen)
  const initial = await page.evaluate(() => window.initial)
  t.diagnostic('Initial parse ' + initial.parsed + '/' + functions.length + ', folds ' + initial.folds)
  assert.ok(initial.parsed < functions.length && initial.folds > 0 && initial.folds < 200)
  return app
}

test('initial Preview finishes folding all 200 functions beyond the first parse', async t => {
  const { page, key, editor, status, errors } = await openPartial(t, false)
  await page.waitForFunction(() => window.progress().folds === 200)
  assert.deepEqual(await page.evaluate(() => window.foldLines()), Array.from({ length: 200 }, (_, i) => 7 * i + 3))
  await key('ControlOrMeta+End')
  await editor.getByText('fn199', { exact: true }).waitFor()
  await editor.locator('.glimpse-fold').last().waitFor()
  await status('Saved')
  assert.deepEqual(errors, [])
})

test('initial Preview leaves the first function open and folds all 199 remaining functions', async t => {
  const { page, editor, status, errors } = await openPartial(t, true)
  assert.ok(await page.evaluate(() => window.afterOpen.folds === window.initial.folds - 1))
  await page.waitForFunction(size => {
    const { parsed, folds } = window.progress()
    return parsed === size && folds >= 199
  }, functions.length)
  const remaining = await page.evaluate(() => window.foldLines())
  t.diagnostic('After parsing with the first fold opened: ' + remaining.length + ' folds')
  assert.equal(remaining.length, 199)
  assert.deepEqual(remaining, Array.from({ length: 199 }, (_, i) => 7 * (i + 1) + 3))
  assert.equal((await editor.locator('.cm-line').nth(3).innerText()).trim(), 'x += 3')
  await status('Saved')
  assert.deepEqual(errors, [])
})
