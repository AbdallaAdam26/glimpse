import { initialLoad, start } from './fixture.mjs'

const block = 'function read() { return helper() }'
const helper = 'function helper() { return 7 }'
const target = 'docs/example.txt'
const excerpt = 'α\r\n<b>🌙</b>\rthree'
const disk = 'private\n' + excerpt + '\nlast\n'
const request = { id: 'root', path: '/project/app.ts', relativePath: target }
const focused = locator => locator.evaluate(node => node === document.activeElement)

export async function setup(t, {
  width = 960, python = false, direct = false, file = python ? 'app.py' : 'app.ts',
  preferences = { defaultLevel: 4, fontSize: 14 }, source: initialText, symbol,
} = {}) {
  const text = python ? 'def read():\n    return helper()' : block + '\n' + helper
  const app = await start(t, initialText ?? text, width, preferences)
  const { page, key, editor, click, calls } = app
  await page.evaluate(({ disk, file, target }) => {
    window.root = { id: 'root', name: 'project' }
    window.next.path = '/project/' + file
    window.disk = disk
    window.copies = []
    window.attempts = []
    window.rejections = 0
    window.ClipboardItem = class {
      constructor(data) {
        const payload = data['text/plain']
        if (Object.keys(data).length !== 1 || !(payload instanceof Promise)) throw Error('Expected promised plain text')
        this.payload = payload
        payload.catch(() => { window.rejections++ })
        if (window.noPromises) throw Error('Unsupported item')
      }
    }
    Object.defineProperty(navigator, 'clipboard', { value: {
      async write(items) {
        window.attempts.push('write')
        if (window.deny) throw Error('Denied')
        if (items.length !== 1) throw Error('Expected one item')
        const blob = await items[0].payload
        if (!(blob instanceof Blob) || blob.type !== 'text/plain') throw Error('Expected plain text Blob')
        const text = await blob.text()
        if (window.delayWrite) await new Promise((resolve, reject) => { window.denyWrite = () => reject(Error('Denied')) })
        window.copies.push(text)
      },
      async writeText(text) {
        window.attempts.push('writeText')
        window.copies.push(text)
      },
    } })
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd === 'load_workspace_level') return invoke(cmd, args)
      if (!cmd.includes('workspace') && cmd !== 'read_context_attachment' && cmd !== 'read_import_attachment') return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (cmd === 'open_workspace') return window.root
      if (cmd === 'workspace_files') return { files: [file, 'other.md', target], truncated: true }
      if (cmd === 'open_workspace_file') return window.next
      if (cmd === 'read_context_attachment' || cmd === 'read_import_attachment') {
        if (window.delayRead) await new Promise(resolve => { window.resume = resolve })
        if (window.excluded) throw 'Excluded'
        if (cmd === 'read_import_attachment') return window.importFile
        return { relativePath: args.relativePath, text: window.disk }
      }
      throw Error(cmd)
    }
  }, { disk, file, target })
  if (direct) await key('Control+o')
  else {
    await key('Control+p')
    await page.getByRole('option', { name: file }).click()
  }
  await editor.waitFor(initialLoad)
  if (symbol) await editor.getByText(symbol, { exact: true }).click()
  await key('F8')
  await click('Preview context')
  const preview = page.getByRole('region', { name: 'Context preview' })
  const source = preview.getByLabel('Selected source')
  const attach = preview.getByRole('button', { name: /Attach workspace excerpt/ })
  const copy = preview.getByRole('button', { name: 'Copy selected context' })
  const picker = page.getByRole('dialog', { name: 'Attach workspace excerpt' })
  const first = preview.getByLabel('First line')
  const last = preview.getByLabel('Last line')
  const copies = () => page.evaluate(() => window.copies)
  const reads = async () => (await calls()).filter(([cmd]) => cmd === 'read_context_attachment')
  async function choose() {
    await attach.focus()
    await key('Enter')
    await picker.getByRole('combobox').fill('example')
    await picker.getByRole('option', { name: target }).waitFor()
    await key('Enter')
  }
  async function include() {
    await choose()
    await first.fill('2')
    await last.fill('4')
    await click('Include excerpt')
  }
  return { ...app, preview, source, attach, copy, picker, first, last, copies, reads, choose, include }
}

export { block, helper, target, excerpt, request, focused }
