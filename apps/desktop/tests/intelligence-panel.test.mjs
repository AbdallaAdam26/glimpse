import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const source = [
  'const prefix = "🌿"',
  'function decode(raw: string) {',
  '  if (!raw) return null',
  '  return JSON.parse(raw)',
  '}',
].join('\r\n')

const { outputFiles } = await build({
  bundle: true, write: false, outdir: 'memory', jsx: 'automatic',
  stdin: { resolveDir: import.meta.dirname, loader: 'tsx', contents: `
    import { createRoot } from 'react-dom/client'
    import { flushSync } from 'react-dom'
    import { EditorState } from '@codemirror/state'
    import { contextUpdates } from '../src/editor/contextUpdates'
    import { readingLanguage } from '../src/editor/languages'
    import { BlockExplanation } from '../src/intelligence'
    import '../src/context.css'

    const root = createRoot(document.querySelector('#context'))
    window.jumps = []
    window.requests = []
    const resolve = (target, signal) => new Promise((finish, reject) => {
      requests.push({ target, signal, finish, reject })
    })
    let props
    window.render = patch => {
      props = { ...props, ...patch }
      flushSync(() => root.render(<BlockExplanation {...props} jump={line => jumps.push(line)} />))
    }
    window.select = ({ text, path = 'sample.ts', line = 2, revision = 0, enabled, expandTradeoffs }) => {
      const parser = contextUpdates(path, block => render({
        block, path, text, expandTradeoffs, resolve: enabled ? resolve : undefined,
      }))
      for (let i = 0; i < revision; i++) parser.changed()
      const state = EditorState.create({ doc: text, extensions: [readingLanguage(path)] })
      parser.refresh(state.update({ selection: { anchor: state.doc.line(line).from } }).state)
    }
    window.answer = (index, text) => {
      const { target, finish } = requests[index]
      const from = target.from + props.text.replaceAll('\\r\\n', '\\n').slice(target.from).indexOf('JSON.parse')
      const behavior = { text, from, to: from + 10 }
      finish(JSON.stringify({ ...target, behavior, strengths: [], tradeoffs: [] }))
    }
  ` },
})

async function mount(t) {
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 320, height: 540 } })
  page.setDefaultTimeout(3000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.route('**/*', route => {
    errors.push(route.request().url())
    return route.abort()
  })
  t.after(() => assert.deepEqual(errors, []))
  await page.setContent('<main id="context"></main>')
  for (const file of outputFiles) {
    if (file.path.endsWith('.css')) await page.addStyleTag({ content: file.text })
    else await page.addScriptTag({ content: file.text })
  }
  return page
}

test('the active parser supplies keyboard-accessible local evidence and resets disclosures on edit', async t => {
  const page = await mount(t)
  await page.evaluate(text => select({ text }), source)
  const local = page.getByRole('group', { name: 'Local parser evidence' })
  await local.getByText('Local parser evidence').waitFor()
  assert.equal(await local.locator('details[open]').count(), 0)
  for (const [label, name] of [['Strengths', /skips/], ['Trade-offs', /SyntaxError/]]) {
    await local.getByText(label, { exact: true }).press('Enter')
    await local.getByRole('button', { name }).press('Space')
  }
  assert.deepEqual(await page.evaluate(() => jumps), [3, 4])
  assert.ok(await local.evaluate(node => node.scrollWidth <= node.clientWidth))
  await page.evaluate(text => select({ text, revision: 1 }), source.replace('raw: string', 'raw: any'))
  assert.equal(await local.locator('details[open]').count(), 0)
  await page.evaluate(text => select({ text, expandTradeoffs: true }), source)
  await local.getByRole('button', { name: /SyntaxError/ }).waitFor()
  await page.evaluate(() => select({ text: 'function decode() {}', line: 1 }))
  assert.equal(await page.locator('#context').innerHTML(), '')
  assert.equal(await page.evaluate(() => requests.length), 0)
})

test('only the latest result appears and markup stays inert with client-owned line jumps', async t => {
  const page = await mount(t)
  const open = path => page.evaluate(({ text, path }) => select({ text, path, enabled: true }), { text: source, path })
  await open('first.ts')
  await open('second.ts')
  assert.deepEqual(await page.evaluate(() => requests.map(r => r.signal.aborted)), [true, false])
  const attack = '<img src="https://invalid.example/x"> [go](javascript:alert(1))'
  await page.evaluate(text => answer(1, text), attack)
  const heading = page.getByText('Provider explanation')
  await heading.press('Enter')
  await page.evaluate(() => answer(0, 'Obsolete'))
  await page.getByText(attack, { exact: true }).click()
  assert.equal(await page.locator('img, a, iframe, object, #context script').count(), 0)
  assert.doesNotMatch(await page.locator('#context').textContent(), /Obsolete/)
  assert.deepEqual(await page.evaluate(() => jumps), [4])
  await page.evaluate(text => select({ text, revision: 1, path: 'second.ts', enabled: true }), source)
  assert.equal(await heading.count(), 0)
  await page.evaluate(() => requests[2].reject(new Error('private error')))
  await page.getByText('Local parser evidence').waitFor()
  assert.doesNotMatch(await page.locator('#context').textContent(), /private error|Provider explanation/)
})

test('mismatched snapshots and cleared selection cancel work without dispatching another request', async t => {
  const page = await mount(t)
  await page.evaluate(text => select({ text, enabled: true }), source)
  await page.evaluate(() => render({ text: 'different buffer' }))
  await page.evaluate(() => render({ block: null }))
  assert.deepEqual(await page.evaluate(() => requests.map(r => r.signal.aborted)), [true])
  assert.equal(await page.locator('#context').innerHTML(), '')
})

test('partial parser evidence remains available locally and never starts a resolver', async t => {
  const page = await mount(t)
  const text = 'function value() { return 42 }\n' + Array.from({ length: 20 }, (_, i) =>
    'function call' + i + '() { value() }').join('\n')
  await page.evaluate(text => select({ text, line: 1, enabled: true }), text)
  await page.getByText('Local parser evidence · Partial').waitFor()
  await page.getByRole('button', { name: /Returns 42.*line 1/ }).click()
  assert.deepEqual(await page.evaluate(() => [jumps, requests.length]), [[1], 0])
})

test('replacing the resolver for the same snapshot cancels the old call and rejects replay', async t => {
  const page = await mount(t)
  await page.evaluate(text => select({ text, enabled: true }), source)
  await page.evaluate(() => render({
    resolve: (target, signal) => new Promise(finish => requests.push({ target, signal, finish })),
  }))
  const [old, next] = await page.evaluate(() => requests.map(r => r.target))
  assert.notEqual(old.requestId, next.requestId)
  assert.deepEqual({ ...old, requestId: next.requestId }, next)
  await page.evaluate(() => {
    const { target } = requests[0]
    const behavior = { text: 'Replayed', from: target.from, to: target.to }
    requests[1].finish(JSON.stringify({ ...target, behavior, strengths: [], tradeoffs: [] }))
    answer(0, 'Cancelled')
  })
  assert.deepEqual(await page.evaluate(() => requests.map(r => r.signal.aborted)), [true, false])
  assert.doesNotMatch(await page.locator('#context').textContent(), /Replayed|Cancelled|Provider explanation/)
})

test('the editor byte limit gates resolver metadata while source stays local', async t => {
  const page = await mount(t)
  const head = 'function read() { /*'
  const tail = '*/ return 42 }'
  const remaining = 128 * 1024 - head.length - tail.length
  const body = '🌿'.repeat(Math.floor(remaining / 4)) + 'a'.repeat(remaining % 4)
  const open = extra => page.evaluate(text => select({ text, line: 1, enabled: true }), head + body + extra + tail)
  await open('')
  await page.waitForFunction(() => requests.length === 1)
  const target = await page.evaluate(() => requests[0].target)
  assert.deepEqual(target, { requestId: target.requestId, revision: 0, from: 0, to: head.length + body.length + tail.length })
  await open('a')
  await page.getByRole('button', { name: /Returns 42/ }).waitFor()
  assert.deepEqual(await page.evaluate(() => requests.map(r => r.signal.aborted)), [true])
})

const policy = { providers: [
  { id: 'chatgpt', status: 'disabled' },
  { id: 'claude', status: 'unsupported' },
  { id: 'opencode', status: 'unsupported' },
] }
const workspace = { id: 'project', relativePath: 'src/sample.ts' }
const file = { path: '/project/src/sample.ts', text: source.replace('!raw', 'raw === "🌿"') }

async function access(t) {
  const page = await mount(t)
  await page.evaluate(({ file, workspace }) => {
    window.checks = []
    window.__TAURI_INTERNALS__ = {
      invoke: (command, args) => new Promise((finish, reject) => checks.push({ command, args, finish, reject })),
    }
    select(file)
    render({ workspace: { ...workspace, extra: 'ignored' } })
  }, { file, workspace })
  return {
    page,
    button: page.getByRole('button', { name: 'Review AI access' }),
    review: page.getByRole('region', { name: 'AI access' }),
    finish: (index, reply = policy) => page.evaluate(([i, value]) => checks[i].finish(value), [index, reply]),
  }
}

test('access review is keyboard-only capable and sends exactly workspace identity after activation', async t => {
  const { page, button, review, finish } = await access(t)
  await button.focus()
  assert.equal(await page.evaluate(() => checks.length), 0)
  await button.press('Enter')
  await review.getByText('Checking local policy…').waitFor()
  assert.deepEqual(await page.evaluate(() => checks.map(({ command, args }) => [command, args])),
    [['explanation_preflight', { ...workspace, path: file.path }]])
  await finish(0)
  await review.getByText('ChatGPT').waitFor()
  const bytes = Buffer.byteLength(file.text.split('\r\n').slice(1).join('\n'))
  assert.ok((await review.innerText()).includes('L2–5 · ' + bytes + ' UTF-8 bytes (LF)'))
  assert.deepEqual(await review.locator('dd').allTextContents(), ['Disabled', 'Unsupported', 'Unsupported'])
  assert.match(await review.innerText(), /Local only · No source shared/)
  assert.match(await review.innerText(), /grants no permissions/)
  assert.doesNotMatch(await review.innerText(), /sample.ts|decode|🌿|JSON.parse/)
  assert.equal(await page.evaluate(() => requests.length), 0)
  await button.press('Escape')
  assert.equal(await review.count(), 0)
  assert.ok(await button.evaluate(el => document.activeElement === el))
})

test('preflight refusals and unexpected provider replies show no policy or error details', async t => {
  const { page, button, review, finish } = await access(t)
  await button.press('Space')
  await page.evaluate(() => checks[0].reject('sensitive error'))
  await review.getByText('Unable to verify AI access.').waitFor()
  assert.doesNotMatch(await review.innerText(), /sensitive error|ChatGPT/)
  await button.click()
  await button.click()
  await finish(1, { ...policy, permission: 'granted' })
  await review.getByText('Unable to verify AI access.').waitFor()
  assert.doesNotMatch(await review.innerText(), /granted|ChatGPT|Claude|OpenCode/)
})

test('dismissal and workspace, block and file changes discard pending preflight replies', async t => {
  const { page, button, review, finish } = await access(t)
  await button.click()
  await button.press('Escape')
  await button.click()
  await finish(0)
  await review.getByText('Checking local policy…').waitFor()
  await page.evaluate(workspace => render({ workspace: { ...workspace, id: 'other' } }), workspace)
  await finish(1)
  assert.equal(await button.getAttribute('aria-expanded'), 'false')
  await button.click()
  await page.evaluate(file => select({ ...file, revision: 1 }), file)
  await finish(2)
  assert.equal(await button.getAttribute('aria-expanded'), 'false')
  await button.click()
  await page.evaluate(file => select({ ...file, path: '/other/src/sample.ts' }), file)
  await finish(3)
  assert.equal(await button.getAttribute('aria-expanded'), 'false')
  assert.doesNotMatch(await page.locator('#context').textContent(), /ChatGPT|Claude|OpenCode/)
})

test('review requires a current complete block and matching workspace path even without insights', async t => {
  const { page, button } = await access(t)
  for (const invalid of [null, { ...workspace, id: '' }, { ...workspace, relativePath: '../sample.ts' },
    { ...workspace, relativePath: 'other.ts' }]) {
    await page.evaluate(workspace => render({ workspace }), invalid)
    assert.equal(await button.count(), 0)
  }
  await page.evaluate(({ workspace, file }) => render({ workspace, text: file.text.replace('raw', 'foo') }), { workspace, file })
  assert.equal(await button.count(), 0)
  await page.evaluate(file => select({ ...file, text: '/** ' + 'x'.repeat(810) + ' */\nfunction read() { return 42 }' }), file)
  await page.getByText(/Local parser evidence · Partial/).waitFor()
  assert.equal(await button.count(), 0)
  await page.evaluate(file => select({ ...file, text: '\nfunction read() {}' }), file)
  await button.waitFor()
  assert.equal(await page.evaluate(() => checks.length), 0)
})

test('source review mounts only on request, numbers the measured block and keeps warning values out of labels', async t => {
  const { page, button, review, finish } = await access(t)
  const lines = [
    'function review() {',
    '  const password = "fixture-only"',
    '',
    '  const header = "-----BEGIN PRIVATE KEY-----"',
    '  const apiKey = ""',
    '  const accessToken = config.value',
    '  const html = "<img src=https://invalid.example/a>🌿"',
    '  return html',
    '}',
  ]
  const text = ['const before = 0', '', ...lines, 'const after = 1'].join('\r\n').replace('only"\r\n', 'only"\r')
  await page.evaluate(input => {
    select(input)
    render({ dirty: true })
  }, { ...file, text, line: 3 })
  await button.press('Enter')
  const toggle = review.getByRole('button', { name: 'Review source' })
  const preview = review.getByRole('region', { name: 'Source review' })
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  assert.equal(await review.locator('pre').count(), 0)
  assert.doesNotMatch(await review.textContent(), /fixture-only|PRIVATE KEY/)
  await toggle.press('Space')
  const code = preview.getByLabel('Reviewed source')
  assert.equal(await code.textContent(), lines.join('\n'))
  assert.deepEqual((await preview.locator('[aria-hidden=true]').textContent()).split('\n'),
    lines.map((_, index) => String(index + 3)))
  assert.ok((await review.innerText()).includes('L3–11 · ' + Buffer.byteLength(lines.join('\n')) + ' UTF-8 bytes (LF)'))
  assert.deepEqual(await preview.getByRole('listitem').allTextContents(),
    ['L4 · Possible credential', 'L6 · Possible private key'])
  assert.match(await preview.innerText(), /Local only · Unsaved changes/)
  assert.match(await preview.innerText(), /may miss sensitive text/)
  assert.equal(await preview.locator('img, a, iframe, button, input, script').count(), 0)
  assert.ok(await review.evaluate(el => el.scrollWidth <= el.clientWidth))
  await finish(0)
  await review.getByText('ChatGPT').waitFor()
  await toggle.press('Tab')
  assert.ok(await code.evaluate(el => document.activeElement === el))
  await page.keyboard.press('ArrowRight')
  await page.waitForFunction(() => document.querySelector('.review-lines').scrollLeft > 0)
  await page.keyboard.press('Escape')
  assert.ok(await toggle.evaluate(el => document.activeElement === el))
  assert.equal(await review.locator('pre').count(), 0)
  assert.equal(await button.getAttribute('aria-expanded'), 'true')
  await toggle.press('Enter')
  assert.equal(await code.textContent(), lines.join('\n'))
  await page.evaluate(() => render({ dirty: false }))
  await preview.getByText('Local only · Saved').waitFor()
  assert.deepEqual(await page.evaluate(() => checks.map(({ command, args }) => [command, args])),
    [['explanation_preflight', { ...workspace, path: file.path }]])
})

test('a revised block clears expanded source and warnings, even with a late policy reply', async t => {
  const { page, button, review, finish } = await access(t)
  const lines = Array.from({ length: 12 }, (_, index) => '  password = "example-' + index + '"')
  const text = ['','function review() {', ...lines, '}'].join('\n')
  await page.evaluate(input => select(input), { ...file, text })
  await button.click()
  const toggle = review.getByRole('button', { name: 'Review source' })
  await toggle.click()
  assert.equal(await review.getByRole('listitem').count(), 10)
  assert.match(await review.innerText(), /first 10 warnings/)
  assert.equal(await review.locator('pre').textContent(), text.slice(1))
  await page.evaluate(input => select(input), { ...file, text: '\nfunction review() { return 1 }', revision: 1 })
  await finish(0)
  assert.equal(await button.getAttribute('aria-expanded'), 'false')
  assert.doesNotMatch(await page.locator('#context').textContent(), /example-0|Possible credential|ChatGPT/)
  await button.click()
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false')
  await toggle.click()
  assert.equal(await review.locator('pre').textContent(), 'function review() { return 1 }')
  assert.equal(await review.getByRole('listitem').count(), 0)
  assert.match(await review.innerText(), /may miss sensitive text/)
  assert.equal(await page.evaluate(() => checks.length), 2)
})
