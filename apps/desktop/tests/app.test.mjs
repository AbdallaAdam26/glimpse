import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { serveApp } from './app.mjs'

const languages = Object.fromEntries(await Promise.all(['shop.go', 'Shop.java', 'shop.php', 'shop.c'].map(async name =>
  [name, await readFile(new URL('fixtures/languages/' + name, import.meta.url), 'utf8')])))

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

  scenario('Newer languages are explained and drawn without AI', { files: languages }, async app => {
    const line = (name, text) => languages[name].split('\n').findIndex(row => row.includes(text)) + 1
    await app.openFolder()
    for (const [name, at, seen] of [['shop.go', 'session, ok', 'Find the session'], ['Shop.java', 'mailer.send', 'Choose a user to follow'],
      ['shop.php', '$sent = []', 'Choose a user to follow'], ['shop.c', 'goto fail', 'so, it jumps to']]) {
      await app.openFile(name)
      await app.select(line(name, at))
      await shown(app.panel.getByText(seen).first())
    }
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

  scenario('Resting in a function draws what happens and shows where it fits', {}, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/session.ts')
    await shown(app.panel.getByText('This file defines 1 function.'))
    await app.select(5)
    await shown(app.panel.getByRole('heading', { name: 'validateSession' }))
    await shown(app.panel.getByText('Uses key to find session, makes sure it’s complete, then checks whether expiry is later than now.'))
    const answer = app.panel.getByRole('status')
    await shown(answer.getByText('expiry is 20 min after now, so it answers yes.'))
    const now = app.panel.getByRole('slider', { name: 'now' })
    await now.press('End')
    await shown(answer.getByText('expiry is 30 min before now, so it answers no.'))
    // The moment both are the same is a row of its own.
    await app.panel.getByRole('button', { name: '2:30 PM 2:30 PM No' }).click()
    await shown(answer.getByText('expiry and now are the same, so it answers no.'))
    const check = app.panel.locator('.checks').getByRole('button')
    await check.nth(1).click()
    await shown(app.panel.getByText('ExpiresAt is missing').or(app.panel.getByText('expiresAt is missing')))
    await shown(answer.getByText('The answer is no.'))
    assert.equal(await now.count(), 0)
    await check.nth(1).click()
    await shown(now)
    // The same thing has the same color in the code and in the panel.
    const color = (locator, property) => locator.first().evaluate((node, property) => getComputedStyle(node)[property], property)
    assert.equal(await color(page.locator('.cm-thing', { hasText: 'session' }), 'borderBottomColor'),
      await color(app.panel.locator('.lead code', { hasText: 'session' }), 'color'))

    await shown(app.panel.getByRole('button', { name: /requireAuth.*middleware\.ts/ }))
    await app.panel.locator('.fit').getByRole('button', { name: /readCache/ }).click()
    await shown(app.panel.getByRole('heading', { name: 'readCache' }))
    await page.getByRole('button', { name: 'Back' }).click()
    await shown(app.panel.getByRole('heading', { name: 'validateSession' }))
    assert.deepEqual(await app.calls('ai_explain'), [])
  })

  scenario('In-depth adds the exact code, and steps light up and jump to their lines', {}, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/middleware.ts')
    await app.select(3)
    const step = app.panel.getByRole('button', { name: /If cookie is empty or false\s*Answers no/ })
    await shown(step)
    assert.equal(await app.panel.locator('.source-row').count(), 0)
    await app.panel.getByRole('button', { name: 'In-depth' }).click()
    await shown(app.panel.locator('.source-row', { hasText: 'if (!cookie) return false' }))
    await step.hover()
    await shown(page.locator('.cm-evidence', { hasText: '!cookie' }))
    await step.click()
    await shown(page.locator('.cm-activeLine', { hasText: '!cookie' }))
  })

  scenario('A loop can be followed one turn at a time', { files: { 'src/send.js': 'function send(users) {\n  for (const user of users) {\n    if (!user.email) continue\n    mail(user)\n  }\n}\n' } }, async (app) => {
    await app.openFolder()
    await app.openFile('src/send.js')
    await app.select(3)
    const turns = app.panel.getByRole('list', { name: 'Turns of the loop' }).getByRole('listitem')
    await shown(turns.nth(1))
    assert.equal(await turns.count(), 2)
    await app.panel.getByRole('button', { name: 'Leo', exact: true }).click()
    await shown(app.panel.locator('.trace [data-current]').getByText('user.email is empty or false, so it skips to the next one.'))
  })

  scenario('Code without a picture still gets its steps', { files: { 'src/pick.js': 'function pick(a) {\n  let b = 0\n  if (a) b = go()\n  return b\n}\n' } }, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/pick.js')
    await app.select(3)
    await shown(app.panel.getByRole('list', { name: 'How it works' }))
    await shown(app.panel.getByText('Only if a has a value: runs go.'))
    assert.equal(await app.panel.locator('.picture').count() + await page.locator('.cm-thing').count(), 0)
  })

  scenario('Nothing is sent until an AI is connected and the folder is allowed', {}, async (app, page) => {
    await reply(page)
    await app.openFolder()
    await app.openFile('src/cache.ts')
    await app.select(2, 4)
    await page.getByRole('button', { name: 'Settings' }).click()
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

  scenario('Stopping an answer keeps it stopped', { ai: { connected: true, allowed: true } }, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/cache.ts')
    await app.select(2, 4)
    // Asked for by hand before Glimpse would have asked by itself.
    await app.panel.getByRole('button', { name: 'Explain these lines' }).click()
    await app.panel.getByRole('button', { name: 'Stop', exact: true }).click()
    await page.waitForTimeout(1100)
    assert.equal((await app.calls('ai_explain')).length, 1)
    await shown(app.panel.getByRole('button', { name: 'Explain these lines' }))
  })

  scenario('An answer can be stopped, retried and reused', { ai: { connected: true, allowed: true } }, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/cache.ts')
    await app.select(2, 4)
    await app.panel.getByRole('button', { name: 'Stop', exact: true }).click()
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

  scenario('Both sides can be dragged, and a double-click puts them back', {}, async (app, page) => {
    await app.openFolder()
    await app.openFile('src/session.ts')
    for (const [name, selector, sign] of [['Explorer width', '.explorer', 1], ['Explanation width', '.explain', -1]]) {
      const divider = page.getByRole('separator', { name })
      const width = async () => Math.round((await page.locator(selector).boundingBox()).width)
      const before = await width()
      const { x, y, height } = await divider.boundingBox()
      await page.mouse.move(x + 4, y + height / 2)
      await page.mouse.down()
      await page.mouse.move(x + 4 + 60 * sign, y + 40, { steps: 5 })
      await page.mouse.up()
      assert.equal(await width(), before + 60)
      await divider.dblclick()
      assert.equal(await width(), before)
    }
  })

  scenario('A file never claims to need AI while it is being read', { files: { 'notes.txt': 'hello\n', 'set.ts': 'x = 1\n' } }, async (app, page) => {
    await app.openFolder()
    await page.evaluate(() => {
      window.said = []
      new MutationObserver(() => said.push(document.querySelector('.explain')?.innerText ?? '')).observe(document.body, { subtree: true, childList: true, characterData: true })
    })
    await app.openFile('src/session.ts')
    await shown(app.panel.getByText('This file defines 1 function.'))
    assert.deepEqual(await page.evaluate(() => said.filter(text => /\bAI\b/.test(text))), [])
    await app.openFile('set.ts')
    await shown(app.panel.getByText('There are no functions or types in this file to explain.'))
    await app.openFile('notes.txt')
    await shown(app.panel.getByText('connect an AI model in Settings', { exact: false }))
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
    await shown(app.panel.locator('.fit'))
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.explain-scroll, .topbar, .frame, .filebar')]
      .filter(element => element.scrollWidth > element.clientWidth + 1).map(element => element.className)), [])
    assert.ok((await app.code.boundingBox()).width > 180)
  })

  await Promise.all(running)
})
