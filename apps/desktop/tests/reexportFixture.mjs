import { definition, openReferenceWorkspace, source } from './referenceFixture.mjs'

const command = 'peek_workspace_import'
const barrel = { relativePath: 'lib/index.ts', text: "export { helper } from './impl';" }
const target = { relativePath: 'lib/impl.js', text: definition }
const args = { id: 'root', fromPath: '/project/api.ts', specifier: './lib' }
const pair = [args, { ...args, reexport: 'helper' }]

async function open(t) {
  const app = await openReferenceWorkspace(t, 1040, 'api.ts', source, barrel)
  const { page, primary, key, requests } = app
  await page.evaluate(({ command, target }) => {
    window.finalFile = target
    window.batch = [window.definition.relativePath]
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (cmd !== command || !Object.hasOwn(args, 'reexport')) return invoke(cmd, args)
      window.calls.push([cmd, args])
      if (window.defer) await new Promise(resolve => { window.resume = resolve })
      if (window.denied) throw 'Unavailable'
      return window.finalFile
    }
  }, { command, target })
  const reads = () => requests(command)
  const show = page.getByRole('button', { name: 'Peek work' })
  async function context() {
    await primary.getByText('run', { exact: true }).click()
    await key('F8')
    await show.waitFor()
  }
  return { ...app, context, reads, show }
}

export { open, command, barrel, target, args, pair }
