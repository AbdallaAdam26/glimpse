import assert from 'node:assert/strict'
import { test } from 'node:test'
import { serveApp } from './app.mjs'

const answer = { summary: 'Reads one saved entry.', fits: 'The session check relies on it.', steps: [{ from: 2, to: 2, kind: 'do', label: 'Look up', text: 'Looks it up.', exit: null, detail: 'Uses Map.get.' }],
  watch: ['Broken data throws an error.'] }

// Each scenario has its own browser context, so a few can run side by side.
test('Glimpse', { concurrency: 4 }, async t => {
  const open = await serveApp(t)
  const running = []
  const scenario = (name, options, run) => running.push(t.test(name, { timeout: 20_000 }, async () => {
    const app = await open(options)
    try {
      await run(app, app.page)
      assert.deepEqual(app.errors, [])
    } finally {
      await app.close()
    }
  }))
  const shown = locator => locator.waitFor()
  const reply = page => page.evaluate(value => { desktop.reply = value }, answer)

  scenario('Home opens a folder, a file or a recent folder', { recents: [{ key: 'k1', name: 'field-notes', location: '~/Code' }] }, async (app, page) => {
    await page.getByRole('button', { name: /field-notes/ }).click()
    await shown(page.getByRole('tree'))
    assert.deepEqual(await app.calls('open_recent_workspace'), [{ key: 'k1' }])
    await page.getByText('Pick a file on the left').waitFor()
  })

  scenario('One file on its own works without a folder', {}, async (app, page) => {
    await page.getByRole('button', { name: /Open a single file/ }).click()
    await shown(app.panel.getByRole('heading', { name: 'greet' }))
    assert.equal(await page.getByRole('tree').count(), 0)
    assert.equal(await page.getByRole('button', { name: /^Search / }).count(), 0)
  })

  scenario('The explorer works from the keyboard', {}, async (app, page) => {
    await app.openFolder()
    await page.getByRole('treeitem').first().focus()
    await page.keyboard.press('ArrowRight')
    await shown(page.getByRole('treeitem', { name: 'cache.ts' }))
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await shown(app.code)
    assert.equal(await page.locator('[aria-current]').getAttribute('data-path'), 'src/cache.ts')
  })

  scenario('Resting in a function explains it, draws its choices and shows where it fits', {}, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/session.ts')
    await shown(app.panel.getByText('This file defines 1 function.'))
    await app.select(5)
    await shown(app.panel.getByRole('heading', { name: 'validateSession' }))
    const map = app.panel.getByRole('list', { name: 'How it works' })
    await shown(map.locator('[data-kind=used]'))
    assert.deepEqual(await map.locator('.said h3').allInnerTexts(), ['Used by', 'Run', 'Check', 'Check', 'Check', 'Answer', 'Uses'])
    // Each explanation sits level with its picture.
    for (const row of await map.locator('.stop').all()) {
      const [node, said] = [await row.locator('.node').boundingBox(), await row.locator('.said').boundingBox()]
      assert.ok(Math.abs(node.y - said.y) < 2 && said.x > node.x + node.width)
    }
    await shown(app.panel.getByRole('button', { name: /middleware\.ts/ }))
    await app.panel.locator('[data-kind=uses]').getByRole('button', { name: /readCache/ }).click()
    await shown(app.panel.getByRole('heading', { name: 'readCache' }))
    await page.getByRole('button', { name: 'Back' }).click()
    await shown(app.panel.getByRole('heading', { name: 'validateSession' }))
    assert.deepEqual(await app.calls('ai_explain'), [])
  })

  scenario('In-depth adds the exact code, and steps light up and jump to their lines', {}, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/cache.ts')
    await app.select(1)
    await shown(app.panel.getByText('If so, stops and answers nothing.'))
    assert.equal(await app.panel.locator('.source-row').count(), 0)
    await app.panel.getByRole('button', { name: 'In-depth' }).click()
    const step = app.panel.getByRole('button', { name: /Checks whether entry is missing/ })
    await shown(app.panel.locator('.source-row', { hasText: 'if (entry === undefined) return null' }))
    await step.hover()
    await shown(page.locator('.cm-evidence', { hasText: 'undefined' }))
    await step.click()
    await shown(page.locator('.cm-activeLine', { hasText: 'undefined' }))
  })

  scenario('Nothing is sent until an AI is connected and the folder is allowed', {}, async (app, page) => {
    await reply(page)
    await app.openFolder()
    await app.openFile('src/cache.ts')
    await app.select(2, 4)
    await app.panel.getByRole('button', { name: 'Connect AI' }).click()
    await page.getByLabel('API key').fill('test-key')
    await page.getByRole('button', { name: 'Connect', exact: true }).click()
    await shown(page.getByRole('button', { name: 'Disconnect' }))
    await page.getByRole('button', { name: 'Close' }).click()
    await shown(app.panel.getByText(/Let OpenCode Go explain code in this folder/))
    await page.waitForTimeout(900)
    assert.deepEqual(await app.calls('ai_explain'), [])
    assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes('test-key'))

    await app.panel.getByRole('button', { name: 'Allow for this folder' }).click()
    await shown(app.panel.getByText('Reads one saved entry.'))
    await shown(app.panel.getByText('The session check relies on it.'))
    const [{ id, request }] = await app.calls('ai_explain')
    assert.equal(id, 'w1')
    assert.deepEqual([request.kind, request.from, request.to, request.deep, request.file], ['lines', 2, 4, false, 'src/cache.ts'])
    assert.ok(request.usedBy.some(line => line.startsWith('src/session.ts:4')))
  })

  scenario('An answer can be stopped, retried and reused', { ai: { connected: true, allowed: true } }, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/cache.ts')
    await app.select(2, 4)
    await app.panel.getByRole('button', { name: 'Stop' }).click()
    await shown(app.panel.getByRole('button', { name: 'Explain these lines' }))
    await page.evaluate(() => { desktop.fail.ai_explain = 'Couldn’t reach the AI service.' })
    await app.panel.getByRole('button', { name: 'Explain these lines' }).click()
    await shown(app.panel.getByRole('alert'))
    await page.evaluate(() => { delete desktop.fail.ai_explain })
    await reply(page)
    await app.panel.getByRole('button', { name: 'Try again' }).click()
    await shown(app.panel.getByText('Reads one saved entry.'))
    const before = (await app.calls('ai_explain')).length
    await app.select(1)
    await app.select(2, 4)
    await shown(app.panel.getByText('Reads one saved entry.'))
    await page.waitForTimeout(900)
    assert.equal((await app.calls('ai_explain')).length, before)
  })

  scenario('With automatic explanations off, AI waits for the shortcut', { ai: { connected: true, allowed: true } }, async (app, page) => {
    await reply(page)
    await app.openFolder()
    await page.getByRole('button', { name: 'Settings' }).click()
    await page.getByRole('switch', { name: /Explain what I highlight/ }).click()
    await page.getByRole('button', { name: 'Close' }).click()
    await app.openFile('src/cache.ts')
    await app.select(2, 4)
    await page.waitForTimeout(900)
    assert.deepEqual(await app.calls('ai_explain'), [])
    await page.keyboard.press('ControlOrMeta+e')
    await shown(app.panel.getByText('Reads one saved entry.'))
  })

  scenario('Typing, undoing and saving', {}, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/cache.ts')
    await app.select(1)
    await page.keyboard.type('x')
    await shown(page.getByText('Unsaved', { exact: true }))
    await page.keyboard.press('ControlOrMeta+z')
    await page.getByText('Unsaved', { exact: true }).waitFor({ state: 'detached' })
    await page.keyboard.type('// kept')
    await page.keyboard.press('ControlOrMeta+s')
    await page.getByText('Unsaved', { exact: true }).waitFor({ state: 'detached' })
    assert.match(await page.evaluate(() => desktop.disk.get('src/cache.ts')), /^\/\/ kept/)
  })

  scenario('Unsaved edits are never dropped without asking', {}, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/cache.ts')
    await app.select(1)
    await page.keyboard.type('// draft')
    await page.locator('[data-path="src/index.ts"]').click()
    await page.getByRole('button', { name: 'Keep editing' }).click()
    assert.match(await app.code.innerText(), /^\/\/ draft/)
    await page.evaluate(() => { void desktop.emit('tauri://close-requested', null) })
    await shown(page.getByRole('button', { name: 'Discard and close' }))
    await page.keyboard.press('Escape')
    assert.deepEqual(await app.calls('plugin:window|destroy'), [])
    await page.locator('[data-path="src/index.ts"]').click()
    await page.getByRole('button', { name: 'Discard and open' }).click()
    await shown(page.locator('.crumbs strong', { hasText: 'index.ts' }))
  })

  scenario('Typing waits while another file is opening, and returns if it fails', {}, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/cache.ts')
    await app.select(1)
    const before = await app.code.innerText()
    const hold = () => page.evaluate(() => { desktop.wait.open_workspace_file = new Promise(resolve => { desktop.go = resolve }) })
    await hold()
    await page.locator('[data-path="src/index.ts"]').click()
    await app.code.focus()
    await page.keyboard.type('lost?')
    assert.equal(await app.code.innerText(), before)
    await page.evaluate(() => { desktop.fail.open_workspace_file = 'Gone.'; desktop.go() })
    await shown(page.getByRole('alert'))
    await app.select(1)
    await page.keyboard.type('// kept ')
    assert.match(await app.code.innerText(), /^\/\/ kept/)
  })

  scenario('A file changed elsewhere is noticed and can be reloaded', {}, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/cache.ts')
    await app.select(1)
    await page.keyboard.type('// mine ')
    await page.evaluate(() => { desktop.disk.set('src/cache.ts', '// theirs\n'); desktop.diskState = 'modified' })
    await page.keyboard.press('ControlOrMeta+s')
    await shown(page.getByText('This file changed on disk. Your edits are still here.'))
    assert.match(await app.code.innerText(), /^\/\/ mine/)
    await page.getByRole('button', { name: 'Reload' }).click()
    await page.getByRole('button', { name: 'Discard and reload' }).click()
    await shown(page.locator('.cm-line', { hasText: '// theirs' }))
  })

  scenario('Search finds files by name and text by content', {}, async (app, page) => {
    await app.openFolder()
    await page.keyboard.press('ControlOrMeta+p')
    await page.getByRole('combobox').fill('midd')
    await shown(page.getByRole('option', { name: /middleware\.ts/ }))
    await page.keyboard.press('Enter')
    await shown(page.locator('.crumbs strong', { hasText: 'middleware.ts' }))
    await page.keyboard.press('ControlOrMeta+Shift+f')
    await page.getByRole('combobox').fill('json.parse')
    await page.getByRole('option', { name: /cache\.ts/ }).click()
    await shown(page.locator('.cm-activeLine', { hasText: 'JSON.parse' }))
  })

  scenario('Line numbers stay readable when long lines scroll sideways', { files: { 'src/long.js': 'const line = "' + 'x'.repeat(600) + '"\n' } }, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/long.js')
    await page.locator('.cm-scroller').evaluate(element => { element.scrollLeft = 400 })
    const back = await page.locator('.cm-gutters').evaluate(element => getComputedStyle(element).backgroundColor)
    assert.match(back, /^rgb\(/, 'the line numbers need a solid background')
  })

  scenario('Find counts, steps through and replaces matches', {}, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/session.ts')
    await page.getByRole('button', { name: 'Find in this file' }).click()
    const find = page.getByRole('search', { name: 'Find in this file' })
    const field = find.getByRole('textbox', { name: 'Find' })
    await page.keyboard.type('SESSION')
    const all = await find.locator('output').innerText()
    assert.match(all, /^\d+ results$/)
    await page.keyboard.press('Enter')
    await shown(find.getByText(/^1 of \d+$/))
    await page.keyboard.press('Shift+Enter')
    await shown(find.getByText(/^(\d+) of \1$/))
    await find.getByRole('button', { name: 'Match case' }).click()
    await shown(find.getByText('No results'))
    await find.getByRole('button', { name: 'Use a pattern (regex)' }).click()
    await field.fill('(')
    await shown(find.getByText('Invalid pattern'))
    await find.getByRole('button', { name: 'Use a pattern (regex)' }).click()
    await field.fill('"number"')
    await find.getByRole('button', { name: 'Replace', exact: true }).click()
    await find.getByRole('textbox', { name: 'Replace with' }).fill('"bigint"')
    await find.getByRole('button', { name: 'All' }).click()
    await shown(app.code.getByText('"bigint"'))
    await page.keyboard.press('Escape')
    assert.equal(await find.count(), 0)
  })

  scenario('Code folds, and the explained part is marked beside its lines', {}, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/session.ts')
    await app.select(4)
    await shown(page.locator('.crumbs', { hasText: 'validateSession' }))
    assert.equal(await page.locator('.cm-lineNumbers .cm-explained').count(), 8)
    await page.locator('.cm-gutters').hover()
    await page.locator('.cm-fold:not(.closed)').first().click()
    await shown(page.locator('.cm-foldPlaceholder'))
    assert.equal(await page.getByText('const expiry').count(), 0)
    await page.locator('.cm-fold.closed:visible').click()
    await shown(page.getByText('const expiry'))
    await page.getByRole('button', { name: 'Hide explanation' }).click()
    await page.locator('.cm-explained').first().waitFor({ state: 'detached' })
  })

  scenario('Tab and brackets follow the file', { files: { 'four.py': 'def go():\n    run()\n' } }, async (app, page) => {
    await app.openFolder()
    await app.openFile('four.py')
    await app.select(3)
    await page.keyboard.press('Tab')
    await page.keyboard.type('print(')
    assert.equal(await page.locator('.cm-line').nth(2).innerText(), '    print()')
  })

  scenario('A file opened from a search result still gets its overview', {}, async (app, page) => {
    await app.openFolder()
    await page.keyboard.press('ControlOrMeta+Shift+f')
    await page.getByRole('combobox').fill('import { readCache }')
    await page.getByRole('option').first().click()
    await shown(app.panel.getByText('This file defines', { exact: false }))
  })

  scenario('Side panels hide, resize and stay that way', {}, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/cache.ts')
    const divider = page.getByRole('separator', { name: 'Explanation width' })
    const width = async () => (await app.panel.boundingBox()).width
    const before = await width()
    await divider.focus()
    await page.keyboard.press('ArrowLeft')
    await page.waitForFunction(before => document.querySelector('.explain').getBoundingClientRect().width > before, before)
    await page.keyboard.press('ControlOrMeta+b')
    await page.getByRole('tree').waitFor({ state: 'detached' })
    await page.getByRole('button', { name: 'Hide explanation' }).click()
    await app.panel.waitFor({ state: 'detached' })
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('glimpse.preferences')))
    assert.deepEqual([saved.explorer, saved.panel, saved.panelWidth > before], [false, false, true])
  })

  scenario('Nothing spills out of the smallest window', { context: { viewport: { width: 820, height: 520 } } }, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/session.ts')
    await app.select(5)
    await shown(app.panel.getByRole('heading', { name: 'validateSession' }))
    await shown(app.panel.locator('[data-kind=uses]'))
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.explain-scroll, .topbar, .frame, .filebar')]
      .filter(element => element.scrollWidth > element.clientWidth + 1).map(element => element.className)), [])
    assert.ok((await app.code.boundingBox()).width > 180)
  })

  await Promise.all(running)
})
