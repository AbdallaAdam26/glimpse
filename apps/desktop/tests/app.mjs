import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { build, preview } from 'vite'

const root = join(import.meta.dirname, '..')
const sample = join(import.meta.dirname, 'fixtures/atlas-api')

async function sampleFiles() {
  const names = (await readdir(sample, { recursive: true, withFileTypes: true })).filter(entry => entry.isFile())
  return Object.fromEntries(await Promise.all(names.map(async entry => {
    const path = join(entry.parentPath, entry.name)
    return [path.slice(sample.length + 1).replaceAll('\\', '/'), await readFile(path, 'utf8')]
  })))
}

/** Builds the real app once and serves it, so tests see what ships. */
export async function serveApp(t) {
  const outDir = await mkdtemp(join(tmpdir(), 'glimpse-app-'))
  await build({ root, logLevel: 'error', build: { outDir, emptyOutDir: true } })
  const server = await preview({ root, logLevel: 'error', build: { outDir }, preview: { port: 0, strictPort: false, host: '127.0.0.1' } })
  const browser = await chromium.launch()
  t.after(async () => {
    await browser.close()
    await server.close()
    await rm(outDir, { recursive: true, force: true })
  })
  const url = 'http://127.0.0.1:' + server.httpServer.address().port
  const files = await sampleFiles()

  /** Opens the app with a stand-in for the desktop side that works on an in-memory folder. */
  return async (options = {}) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 820 }, ...options.context })
    const page = await context.newPage()
    page.setDefaultTimeout(4000)
    const errors = []
    page.on('pageerror', error => errors.push(String(error)))
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    await page.addInitScript(desktop, { files: { ...files, ...options.files }, ai: options.ai, trust: options.trust ?? true, git: options.git ?? null, server: options.server ?? null, drafts: options.drafts ?? [], recents: options.recents ?? [] })
    await page.goto(url)
    return {
      page, errors, close: () => context.close(),
      calls: name => page.evaluate(name => window.desktop.calls.filter(call => call[0] === name).map(call => call[1]), name),
      code: page.locator('.cm-content'),
      panel: page.getByRole('region', { name: 'Explanation' }),
      async openFolder() {
        await page.getByRole('button', { name: /^Open a folder/ }).click()
        await page.getByRole('tree').waitFor()
      },
      async openFile(path) {
        const parts = path.split('/')
        for (let depth = 1; depth <= parts.length; depth++) {
          const row = page.locator('[data-path="' + parts.slice(0, depth).join('/') + '"]')
          if (depth === parts.length || await row.getAttribute('aria-expanded') === 'false') await row.click()
        }
        await page.locator('.tab[aria-selected=true]', { hasText: parts.at(-1) }).waitFor()
        await page.locator('.cm-content').waitFor()
      },
      /** Puts the caret on a line, or highlights from one line through another. */
      async select(from, to) {
        const lines = page.locator('.cm-line')
        await lines.nth(from - 1).click({ position: { x: 2, y: 6 } })
        await page.keyboard.press('Home')
        if (to) {
          for (let line = from; line < to; line++) await page.keyboard.press('Shift+ArrowDown')
          await page.keyboard.press('Shift+End')
        }
      },
    }
  }
}

function desktop({ files, ai, trust, git, server, drafts, recents }) {
  const base = '/work/atlas-api/'
  const disk = new Map(Object.entries(files))
  const state = window.desktop = {
    calls: [], trust, git, server, open: new Set(), disk, diskState: 'unchanged', fail: {}, wait: {}, reply: null,
    ai: { provider: 'go', name: 'OpenCode Go', model: 'qwen3.8-flash', baseUrl: '', connected: false, allowed: false, ...ai },
  }
  let active
  const within = (path, entry) => path === entry || path.startsWith(entry + '/')
  const named = (path, name) => [...path.split('/').slice(0, -1), name].join('/')
  const free = (path, name) => {
    if (name.includes('/')) throw 'A name can’t contain / \\ or :, or end with a dot or a space.'
    if ([...disk.keys()].some(other => within(other, path))) throw 'There is already something called “' + name + '” here.'
  }
  const relative = path => path.startsWith(base) ? path.slice(base.length) : path
  const commands = {
    open_workspace: () => ({ id: 'w1', name: 'atlas-api' }),
    recent_workspaces: () => recents,
    open_recent_workspace: () => ({ id: 'w2', name: 'atlas-api' }),
    list_workspace({ relativePath }) {
      const prefix = relativePath ? relativePath + '/' : ''
      const entries = new Map()
      for (const path of disk.keys()) {
        if (!path.startsWith(prefix)) continue
        const [name, ...rest] = path.slice(prefix.length).split('/')
        entries.set(name, { name, relativePath: prefix + name, directory: rest.length > 0 })
      }
      return { entries: [...entries.values()], truncated: false }
    },
    workspace_files: () => ({ files: [...disk.keys()].sort(), truncated: false }),
    search_workspace({ query, ignoreCase, callerFor }) {
      const matches = []
      const fold = text => ignoreCase ? text.toLowerCase() : text
      for (const [relativePath, text] of disk) {
        if (relativePath === callerFor) continue
        text.split('\n').forEach((row, index) => {
          const at = fold(row).indexOf(fold(query))
          if (at >= 0) matches.push({ relativePath, line: index + 1, column: at + 1, preview: row })
        })
      }
      return { matches, truncated: false, skipped: 0 }
    },
    open_file: () => (active = { path: '/work/notes.py', text: 'def greet(name):\n    return "Hi " + name\n' }),
    open_workspace_file({ relativePath }) {
      active = { path: base + relativePath, text: disk.get(relativePath) }
      state.open.add(active.path)
      return active
    },
    peek_workspace_file: ({ relativePath }) => ({ relativePath, text: disk.get(relativePath) }),
    resolve_workspace_imports: ({ fromPath, specifiers }) => specifiers.map(specifier => {
      const folder = relative(fromPath).split('/').slice(0, -1).join('/')
      const path = folder + '/' + specifier.replace('./', '') + '.ts'
      return disk.has(path) ? path : null
    }),
    verify_workspace_import: () => true,
    save_file({ path, original, text }) {
      if (active.path !== path) throw 'Open this file first.'
      if (disk.get(relative(path)) !== original) throw 'The file changed on disk.'
      disk.set(relative(path), text)
    },
    create_entry({ parent, name, directory }) {
      const path = (parent && parent + '/') + name
      free(path, name)
      // The in-memory folder only knows files, so a new folder gets one.
      disk.set(directory ? path + '/inside.txt' : path, '')
      return path
    },
    rename_entry({ relativePath, name }) {
      const to = named(relativePath, name)
      free(to, name)
      const open = []
      for (const [path, text] of [...disk]) {
        if (!within(path, relativePath)) continue
        const next = to + path.slice(relativePath.length)
        disk.delete(path)
        disk.set(next, text)
        if (!state.open.delete(base + path)) continue
        state.open.add(base + next)
        if (active.path === base + path) active = { path: base + next }
        open.push({ from: base + path, path: base + next, relativePath: next })
      }
      return { relativePath: to, open }
    },
    trash_entry({ relativePath }) {
      const gone = [...state.open].filter(path => within(relative(path), relativePath))
      for (const path of gone) state.open.delete(path)
      for (const path of [...disk.keys()]) if (within(path, relativePath)) disk.delete(path)
      return gone
    },
    switch_file({ path }) { if (!state.open.has(path)) throw 'Open this file first.'; active = { path } },
    close_file({ path }) { if (path) state.open.delete(path); else state.open.clear() },
    save_copy: () => true,
    tools_allowed: () => state.trust,
    allow_tools({ allow }) { state.trust = allow },
    language_tools: ({ relativePath }) => state.server && relativePath.endsWith('.ts')
      ? { name: 'TypeScript', key: 'ts', root: '/work/atlas-api', folder: '/work/atlas-api', identifier: 'typescript', program: 'tsc', install: 'npm install --global typescript', ...state.server.tools } : null,
    start_language({ events }) { state.events = events.id; state.sent = 0; return 1 },
    send_language({ message }) {
      const { id, method, params } = JSON.parse(message)
      ;(state.heard ??= []).push([method, params])
      if (id === undefined || !method) return
      const answers = { initialize: { capabilities: state.server.capabilities }, ...state.server.answers }
      state.say({ id, result: answers[method] ?? null })
    },
    stop_language() {},
    format_text: ({ text }) => state.formatted ? state.formatted(text) : null,
    git_status: () => state.git && { branch: 'main', upstream: true, ahead: 0, behind: 0, hidden: 0, truncated: false, ...state.git.status },
    git_original: ({ relativePath }) => state.git?.originals?.[relativePath] ?? null,
    git_commit() { state.git.status.changes = [] },
    git_restore({ relativePath }) { if (state.git.originals?.[relativePath] !== undefined) disk.set(relativePath, state.git.originals[relativePath]); state.git.status.changes = [] },
    git_branches: () => [{ name: 'main', current: true }, { name: 'quick-fix', current: false }],
    git_switch({ name }) { state.git.status.branch = name },
    git_authors: () => state.git.authors ?? [],
    git_sync() {},
    git_start() { state.git = { status: { upstream: false, changes: [] } } },
    open_terminal({ output, done }) { state.terminal = { output: output.id, done: done.id, typed: '', index: 0 }; return 1 },
    write_terminal({ text }) { state.terminal.typed += text },
    stop_language() {}, drawn_terminal() {}, resize_terminal() {}, close_terminal() {},
    keep_draft() {}, drop_drafts() {}, waiting_drafts: () => drafts,
    find_everywhere({ query: { text, replacement, matchCase } }) {
      const fold = text => matchCase ? text : text.toLowerCase()
      const found = []
      for (const [relativePath, whole] of disk) {
        const matches = []
        whole.split('\n').forEach((row, index) => {
          for (let at = fold(row).indexOf(fold(text)); at >= 0; at = fold(row).indexOf(fold(text), at + text.length)) {
            matches.push({ line: index + 1, from: at, to: at + text.length, text: row, replacement })
          }
        })
        if (matches.length) found.push({ relativePath, matches })
      }
      return { files: found, truncated: false, skipped: 0 }
    },
    rewrite_files({ changes }) {
      if (changes.some(({ relativePath, original }) => disk.get(relativePath) !== original)) throw 'A file changed meanwhile.'
      for (const { relativePath, text } of changes) disk.set(relativePath, text)
    },
    check_active_disk: () => state.diskState,
    read_active_disk: ({ path }) => disk.get(relative(path)),
    reload_active_file({ path, reviewed }) { state.diskState = 'unchanged'; return { path, text: reviewed } },
    ai_status: () => ({ ...state.ai }),
    ai_connect({ provider }) { Object.assign(state.ai, { provider, connected: true }) },
    ai_disconnect() { state.ai.connected = false },
    ai_allow({ allow }) { state.ai.allowed = allow },
    ai_cancel() { state.stop?.('Stopped.') },
    ai_explain: () => new Promise((resolve, reject) => {
      state.stop = reject
      if (state.reply) resolve(state.reply)
      else state.answer = resolve
    }),
  }
  const callbacks = new Map()
  let next = 1
  window.isTauri = true
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} }
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
    transformCallback(callback) { callbacks.set(next, callback); return next++ },
    unregisterCallback: id => callbacks.delete(id),
    async invoke(command, args) {
      if (command === 'plugin:event|listen') { (state.listeners ??= {})[args.event] = args.handler; return args.handler }
      if (command.startsWith('plugin:')) { state.calls.push([command, args]); return null }
      state.calls.push([command, JSON.parse(JSON.stringify(args ?? null))])
      // A test can hold a command open by giving it a promise.
      await state.wait[command]
      if (state.fail[command]) throw state.fail[command]
      if (!commands[command]) throw 'Unknown command ' + command
      return structuredClone(await commands[command](args))
    },
  }
  state.say = message => callbacks.get(state.events)({ index: state.sent++, message: { kind: 'message', text: JSON.stringify({ jsonrpc: '2.0', ...message }) } })
  state.print = text => callbacks.get(state.terminal.output)({ index: state.terminal.index++, message: new TextEncoder().encode(text).buffer })
  state.emit = (event, payload) => callbacks.get(state.listeners[event])?.({ event, id: 1, payload })
}
