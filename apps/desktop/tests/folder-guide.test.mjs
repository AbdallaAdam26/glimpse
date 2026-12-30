import assert from 'node:assert/strict'
import test from 'node:test'
import { launch, start } from './fixture.mjs'
import { folders } from './folderFixture.mjs'

const description = 'Atlas handles local sessions and authentication.'
const snapshot = {
  paths: ['README.md', 'src/main.ts', 'src/middleware.ts', 'src/auth.ts', 'tests/login.test.ts'],
  readme: { relativePath: 'README.md', text: '# Atlas\n\n' + description + '\n\n## Usage\nDo not include this.' },
  truncated: true, skipped: 2,
}

async function setup(t, existing = false) {
  const app = await (existing ? launch : start)(t, 'function main() {}', 360, { defaultLevel: 4, fontSize: 14 })
  const { page, calls } = app
  const browser = await folders(page)
  await page.evaluate(value => { window.guide = value }, snapshot)
  const guide = browser.getByRole('region', { name: 'Reading guide' })
  const toggle = guide.getByRole('button', { name: /^Reading guide/ })
  const filter = browser.getByRole('searchbox')
  const steps = guide.getByRole('list', { name: 'Suggested reading order' }).getByRole('button')
  const requests = async command => (await calls()).filter(([cmd]) => cmd === command).map(([, args]) => args)
  return { ...app, browser, guide, toggle, filter, steps, requests }
}

test('root guide preserves filter focus, attributes plain README text and opens a nested suggestion by keyboard', async t => {
  const { page, key, browser, filter, toggle, guide, steps, requests, editor, errors } = await setup(t)
  await page.evaluate(() => { window.delayGuide = true })
  await key('Control+Shift+o')
  await page.waitForFunction(() => !!window.releaseGuide)
  await browser.getByRole('button', { name: 'src, folder' }).waitFor()
  assert.ok(await filter.evaluate(el => el === document.activeElement))
  await page.keyboard.type('src')
  await page.evaluate(() => window.releaseGuide(window.guide))
  await filter.clear()
  await guide.getByText(description).waitFor()
  assert.ok(await filter.evaluate(el => el === document.activeElement))
  assert.match(await guide.innerText(), /From README.md/)
  assert.match(await guide.innerText(), /Partial guide.*2 entries skipped/s)
  assert.doesNotMatch(await guide.innerText(), /Do not include|recent changes/i)
  assert.deepEqual(await steps.locator('bdi').allTextContents(), ['README.md', 'src/main.ts', 'src/middleware.ts'])
  assert.ok(await browser.evaluate(el => el.scrollWidth <= el.clientWidth))
  await key('Tab')
  assert.ok(await toggle.evaluate(el => el === document.activeElement))
  await key('Enter')
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await key('Space')
  await key('Tab')
  await key('Tab')
  await key('Enter')
  await editor.waitFor()
  assert.deepEqual(await requests('workspace_overview'), [{ id: 'opaque-42' }])
  assert.deepEqual(await requests('open_workspace_file'), [{ id: 'opaque-42', relativePath: 'src/main.ts' }])
  assert.deepEqual(errors, [])
})

test('direct opens bypass the guide and canceled or rejected suggestions retain dirty text and a note draft', async t => {
  const { page, key, editor, browser, click, steps, status, requests, errors } = await setup(t, true)
  assert.deepEqual(await requests('workspace_overview'), [])
  await page.keyboard.insertText('export ')
  await key('F9')
  await page.getByRole('button', { name: /New · L1/ }).click()
  const draft = page.getByLabel('Note text')
  await draft.fill('Keep me')
  await click('Folder')
  const step = steps.last()
  await step.click()
  await page.getByText(/unsaved note draft/).waitFor()
  await click('Cancel')
  assert.ok(await step.evaluate(el => el === document.activeElement))
  assert.deepEqual(await requests('open_workspace_file'), [])
  await page.evaluate(() => { window.fileError = true })
  await key('Enter')
  await click('Discard and open…')
  await browser.getByText(/Unreadable file/).waitFor()
  assert.deepEqual(await requests('open_workspace_file'), [{ id: 'opaque-42', relativePath: 'src/middleware.ts' }])
  await key('Escape')
  await status('Unsaved')
  assert.match(await editor.innerText(), /export function main/)
  assert.equal(await draft.inputValue(), 'Keep me')
  assert.deepEqual(errors, [])
})

test('changing roots ignores late data and refresh handles untrusted README, failed and empty guides', async t => {
  const { page, key, click, guide, browser, steps, filter, requests, errors } = await setup(t)
  await page.evaluate(() => { window.delayGuide = true })
  await key('Control+Shift+o')
  await page.waitForFunction(() => !!window.releaseGuide)
  await page.evaluate(() => {
    window.root = { name: 'second', id: 'next' }
    window.delayGuide = false
    window.guide = { paths: ['main.py'], readme: null, skipped: 0, truncated: false }
  })
  await click('Change folder…')
  await browser.getByText('second').waitFor()
  await page.evaluate(old => window.releaseGuide(old), snapshot)
  await steps.getByText('main.py').waitFor()
  assert.doesNotMatch(await guide.innerText(), /Atlas|README/)
  await click('src, folder')
  await browser.getByText('index.ts').waitFor()
  assert.equal(await guide.count(), 0)
  assert.deepEqual(await requests('workspace_overview'), [{ id: 'opaque-42' }, { id: 'next' }])
  await page.evaluate(() => {
    window.guide.paths.push('README.md')
    window.guide.readme = { relativePath: 'README.md', text: '<img src=x onerror=alert(1)>\n[link](file:///tmp)' }
  })
  await key('Alt+ArrowUp')
  await steps.getByText('README.md').waitFor()
  assert.equal(await guide.locator('img, a, .guide-description').count(), 0)
  await page.evaluate(() => { window.overviewError = true })
  await click('Refresh')
  await guide.getByText(/Guide unavailable/).waitFor()
  assert.ok(await filter.evaluate(el => el === document.activeElement))
  await page.evaluate(() => {
    window.overviewError = false
    window.guide = { paths: [], readme: null, skipped: 0, truncated: false }
  })
  await click('Refresh')
  await page.waitForFunction(() => window.calls.filter(([cmd]) => cmd === 'workspace_overview').length === 5)
  await guide.waitFor({ state: 'hidden' })
  await key('ArrowDown')
  await key('ArrowRight')
  await browser.getByText('index.ts').waitFor()
  assert.deepEqual(errors, [])
})

test('short windows keep directory navigation available and coordinate the guide with explicit searches', async t => {
  const { page, key, browser, toggle, filter, steps, requests, errors } = await setup(t)
  await page.setViewportSize({ width: 350, height: 360 })
  await page.evaluate(() => { window.delayGuide = true })
  await key('Control+Shift+o')
  await page.waitForFunction(() => !!window.releaseGuide)
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.ok(await browser.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight))
  await key('Escape')
  await key('Control+Shift+f')
  const query = page.getByRole('combobox', { name: 'Search text' })
  await query.fill('session')
  await key('Enter')
  await page.getByText('Searching…').waitFor()
  assert.deepEqual(await requests('search_workspace'), [])
  await query.fill('login')
  await key('Enter')
  await page.evaluate(() => {
    window.delaySearch = true
    window.delayGuide = false
    window.releaseGuide(window.guide)
  })
  await page.waitForFunction(() => !!window.releaseSearch)
  assert.deepEqual(await requests('search_workspace'), [{ id: 'opaque-42', query: 'login' }])
  await key('Escape')
  await key('Control+Shift+o')
  await toggle.waitFor()
  assert.ok(await filter.evaluate(el => el === document.activeElement))
  await toggle.press('Enter')
  await browser.getByText(/Checking local files/).waitFor()
  assert.equal((await requests('workspace_overview')).length, 1)
  await page.evaluate(() => window.releaseSearch({ matches: [], skipped: 0, truncated: false }))
  await steps.last().waitFor()
  assert.equal((await requests('workspace_overview')).length, 2)
  await toggle.press('Enter')
  await filter.focus()
  await key('ArrowDown')
  await key('ArrowRight')
  await browser.getByText('index.ts').waitFor()
  assert.deepEqual(errors, [])
})

test('a verified package main takes the entry slot and opens through the usual workspace action', async t => {
  const { page, key, steps, filter, editor, calls, errors } = await setup(t)
  const relativePath = 'src/runtime/bootstrap.js'
  await page.evaluate(path => {
    window.guide.paths.push('package.json', 'index.js', path)
    window.guide.packageMain = path
  }, relativePath)
  await key('Control+Shift+o')
  await steps.getByText('From package.json · main', { exact: true }).waitFor()
  assert.deepEqual(await steps.locator('bdi').allTextContents(), ['README.md', relativePath, 'src/middleware.ts'])
  assert.ok(await filter.evaluate(el => el === document.activeElement))
  await steps.nth(1).press('Enter')
  await editor.waitFor()
  assert.equal(await editor.innerText(), 'loaded')
  const id = 'opaque-42'
  assert.deepEqual(await calls(), [
    ['open_workspace', {}], ['list_workspace', { id, relativePath: '' }],
    ['workspace_overview', { id }], ['open_workspace_file', { id, relativePath }],
  ])
  assert.deepEqual(errors, [])
})

test('absent, malformed and unmatched package entries retain filename hints without exposing manifest data', async t => {
  const { page, key, click, guide, steps, requests, errors } = await setup(t)
  await key('Control+Shift+o')
  await steps.getByText('src/main.ts').waitFor()
  const invalid = [{ main: 'bootstrap.js', extra: 'manifest-only' }, 'missing.js', 'bootstrap', '../bootstrap.js', '././bootstrap.js', 'Bootstrap.js']
  for (const [index, packageMain] of invalid.entries()) {
    const hint = 'src' + index + '/main.ts'
    await page.evaluate(({ hint, packageMain }) => {
      window.guide = { paths: ['package.json', 'bootstrap.js', hint], packageMain, readme: null, skipped: 0, truncated: false }
    }, { hint, packageMain })
    await click('Refresh')
    await steps.getByText(hint, { exact: true }).waitFor()
    assert.deepEqual(await steps.locator('bdi').allTextContents(), [hint])
    assert.match(await guide.innerText(), /Hint · Possible entry point/)
    assert.doesNotMatch(await guide.innerText(), /package\.json|manifest-only|bootstrap/i)
  }
  assert.equal((await requests('workspace_overview')).length, invalid.length + 1)
  assert.deepEqual(await requests('open_workspace_file'), [])
  assert.deepEqual(errors, [])
})

test('a single leading dot slash is accepted only with a root manifest in the overview', async t => {
  const { page, key, click, steps, requests, errors } = await setup(t)
  await page.evaluate(() => {
    window.guide = {
      paths: ['main.js', 'bootstrap.js', 'nested/package.json'], packageMain: './bootstrap.js',
      readme: null, skipped: 0, truncated: false,
    }
  })
  await key('Control+Shift+o')
  await steps.getByText('main.js', { exact: true }).waitFor()
  await page.evaluate(() => window.guide.paths.push('package.json'))
  await click('Refresh')
  await steps.getByText('From package.json · main', { exact: true }).waitFor()
  assert.deepEqual(await steps.locator('bdi').allTextContents(), ['bootstrap.js'])
  assert.deepEqual(await requests('open_workspace_file'), [])
  assert.deepEqual(errors, [])
})

test('the guide prefers verified exports over main and module and opens only on selection', async t => {
  const { page, key, guide, steps, filter, editor, requests, errors } = await setup(t)
  const relativePath = 'src/public.mjs'
  await page.evaluate(packageExport => {
    window.guide.paths.push('package.json', 'lib/legacy.cjs', 'src/client.ts', packageExport)
    Object.assign(window.guide, { packageExport, packageMain: 'lib/legacy.cjs', packageModule: 'src/client.ts' })
  }, relativePath)
  await key('Control+Shift+o')
  await steps.getByText('From package.json · exports', { exact: true }).waitFor()
  assert.deepEqual(await steps.locator('bdi').allTextContents(), ['README.md', relativePath, 'src/middleware.ts'])
  assert.ok(await filter.evaluate(el => el === document.activeElement))
  assert.ok(await guide.evaluate(el => el.scrollWidth <= el.clientWidth))
  assert.deepEqual(await requests('open_workspace_file'), [])
  await steps.nth(1).press('Enter')
  await editor.waitFor()
  assert.deepEqual(await requests('open_workspace_file'), [{ id: 'opaque-42', relativePath }])
  assert.deepEqual(await requests('workspace_overview'), [{ id: 'opaque-42' }])
  assert.deepEqual(errors, [])
})

test('unusable manifest hints fall through to main, module and finally the filename hint', async t => {
  const { page, key, click, steps, guide, requests, errors } = await setup(t)
  await page.evaluate(() => {
    window.guide = {
      paths: ['package.json', 'main.ts', 'client.mjs', 'legacy.cjs', 'generated/public.js'],
      packageExport: 'generated/public.js', packageMain: 'legacy.cjs', packageModule: 'client.mjs',
      readme: null, skipped: 0, truncated: false,
    }
  })
  await key('Control+Shift+o')
  await steps.getByText('From package.json · main', { exact: true }).waitFor()
  assert.deepEqual(await steps.locator('bdi').allTextContents(), ['legacy.cjs'])
  await page.evaluate(() => Object.assign(window.guide, { packageExport: 'missing.js', packageMain: 'Legacy.cjs' }))
  await click('Refresh')
  await steps.getByText('From package.json · module', { exact: true }).waitFor()
  assert.deepEqual(await steps.locator('bdi').allTextContents(), ['client.mjs'])
  await page.evaluate(() => Object.assign(window.guide, {
    packageExport: { default: 'manifest-only' }, packageModule: ['client.mjs'],
  }))
  await click('Refresh')
  await steps.getByText('Hint · Possible entry point', { exact: true }).waitFor()
  assert.deepEqual(await steps.locator('bdi').allTextContents(), ['main.ts'])
  assert.doesNotMatch(await guide.innerText(), /manifest-only|package\.json|client\.mjs/)
  assert.equal((await requests('workspace_overview')).length, 3)
  assert.deepEqual(await requests('open_workspace_file'), [])
  assert.deepEqual(errors, [])
})

test('an expanded reading guide leaves folder rows and keyboard hints visible after resizing', async t => {
  const { page, key, browser, steps } = await setup(t)
  await key('Control+Shift+o')
  await steps.first().waitFor()
  for (const height of [480, 420, 380]) {
    await page.setViewportSize({ width: 320, height })
    assert.ok(await browser.evaluate(node => node.scrollHeight <= node.clientHeight))
    assert.ok(await browser.locator('.folder-results').evaluate(node => node.clientHeight >= 64))
  }
})
