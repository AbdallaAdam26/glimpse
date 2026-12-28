import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'

test('dependency tree groups bindings and only peeks at an explicitly selected verified import', async t => {
  const { outputFiles } = await build({
    bundle: true, write: false, outdir: 'memory', jsx: 'automatic',
    stdin: { resolveDir: import.meta.dirname, loader: 'tsx', contents: `
      import { createRoot } from 'react-dom/client'
      import { DependencyMap } from './DependencyMap'
      const root = createRoot(document.querySelector('#context'))
      window.jumps = []
      window.peeks = []
      window.show = (block, entries) => root.render(<DependencyMap block={block}
        paths={new Map(entries)} jump={line => window.jumps.push(line)}
        renderPeek={(item, path) => {
          window.peeks.push([item.local, path])
          return <div role="region" aria-label="Imported source">{item.local}</div>
        }} />)
    ` },
  })
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 220, height: 320 } })
  page.setDefaultTimeout(3000)
  await page.setContent('<main id="context" style="--node-label:rgb(44,55,66)"></main>')
  for (const file of outputFiles) {
    if (file.path.endsWith('.css')) await page.addStyleTag({ content: file.text })
    else await page.addScriptTag({ content: file.text })
  }
  const imports = [
    { specifier: './tools', imported: 'default', local: 'tools', line: 1 },
    { specifier: './missing', imported: 'missing', local: 'missing', line: 2 },
    { specifier: './tools', imported: 'read', local: 'load', line: 1 },
    { specifier: './other', imported: 'other', local: 'other', line: 3 },
  ]
  const path = 'src/' + 'wide'.repeat(20) + '.ts'
  const show = (rows, target = path, revision = 1, partial = false) =>
    page.evaluate(([block, entries]) => window.show(block, entries),
      [{ name: 'main', imports: rows, revision, partial }, [['./tools', target], ['./missing', null]]])
  await show(imports)
  const tree = page.getByRole('region', { name: 'Dependencies for main' })
  await tree.waitFor()
  assert.equal(await tree.getByRole('list', { name: './tools · ' + path }).getByRole('button').count(), 2)
  assert.match(await tree.innerText(), /Unresolved/)
  assert.match(await tree.innerText(), /Not checked/)
  assert.match(await tree.getByRole('status').innerText(), /Partial/)
  assert.ok(await tree.evaluate(el => el.scrollWidth <= el.clientWidth))
  const first = tree.getByRole('button', { name: /default as tools/ })
  const alias = tree.getByRole('button', { name: /read as load/ })
  const peek = tree.getByRole('button', { name: 'Peek' })
  const preview = tree.getByRole('region', { name: 'Imported source' })
  assert.equal(await first.evaluate(el => getComputedStyle(el).color), 'rgb(44, 55, 66)')
  await first.press('ArrowDown')
  assert.ok(await alias.evaluate(el => el === document.activeElement))
  await page.keyboard.press('Enter')
  await tree.getByRole('button', { name: 'Show import at line 1' }).click()
  assert.deepEqual(await page.evaluate(() => [window.jumps, window.peeks]), [[1], []])
  await peek.press('Space')
  assert.equal(await preview.innerText(), 'load')
  assert.deepEqual(await page.evaluate(() => window.peeks), [['load', path]])
  await page.keyboard.press('Escape')
  assert.equal(await preview.count(), 0)
  assert.ok(await peek.evaluate(el => document.activeElement === el))
  await page.keyboard.press('Escape')
  assert.ok(await alias.evaluate(el => document.activeElement === el))
  await alias.press('Enter')
  await peek.click()
  await alias.press('End')
  await page.keyboard.press('Enter')
  assert.equal(await preview.count(), 0)
  assert.equal(await peek.count(), 0)
  await tree.getByRole('button', { name: /missing/ }).click()
  assert.equal(await peek.count(), 0)
  await tree.getByRole('button', { name: 'Show import at line 2' }).click()
  assert.deepEqual(await page.evaluate(() => window.jumps), [1, 2])
  await first.click()
  await peek.click()
  await show(imports, 'new.ts')
  await preview.waitFor({ state: 'detached' })
  assert.equal(await peek.getAttribute('aria-expanded'), 'false')
  await peek.click()
  await show(imports, 'new.ts', 2)
  await peek.waitFor({ state: 'detached' })
  assert.deepEqual(await page.evaluate(() => window.peeks), [['load', path], ['load', path], ['tools', path], ['tools', 'new.ts']])
  await show([{ specifier: '.helpers', imported: 'parse', local: 'decode', line: 7 }], path, 3, true)
  await tree.getByText('parse as decode').waitFor()
  await show([], path, 4, true)
  await tree.getByText('No direct imports to show.').waitFor()
  assert.match(await tree.getByRole('status').innerText(), /Partial/)
})
