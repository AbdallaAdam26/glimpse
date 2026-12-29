import assert from 'node:assert/strict'
import { a, b, setup } from './pinFixture.mjs'

export const source = 'function first() { return 42 }\nfunction second() { return 7 }'
export const diskCheck = ['check_active_disk', { path: '/project/' + a }]
export const identity = relativePath => ({ id: 'project', path: '/project/' + relativePath, relativePath })

export async function workspace(t, text = source) {
  const app = await setup(t, 360)
  const { page, quick, key, calls } = app
  const network = []
  const origin = new URL(page.url()).origin
  await page.route('**/*', route => {
    const request = route.request()
    if (new URL(request.url()).origin === origin && !['fetch', 'xhr'].includes(request.resourceType())) return route.continue()
    network.push(request.url())
    return route.abort()
  })
  await page.evaluate(({ a, b, text }) => {
    window.clipboardWrites = 0
    const record = async () => { window.clipboardWrites++ }
    Object.defineProperty(navigator, 'clipboard', { value: { write: record, writeText: record } })
    window.files = { [a]: text, [b]: text }
    window.next = { path: '/project/' + a, text }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      window.reviewCommands?.push(cmd)
      if (cmd === 'check_active_disk') {
        window.calls.push([cmd, structuredClone(args)])
        if (window.holdDisk) return new Promise(resolve => { window.releaseDisk = resolve })
        if (window.disk === 'reject') throw 'Private error fixture'
        return window.disk ?? 'unchanged'
      }
      if (cmd !== 'explanation_preflight') return invoke(cmd, args)
      window.calls.push([cmd, structuredClone(args)])
      if (window.holdReview) await new Promise(resolve => { window.releaseReview = resolve })
      if (window.excluded) throw 'Workspace file excluded'
      return { providers: [
        { id: 'chatgpt', status: 'disabled' },
        { id: 'claude', status: 'unsupported' },
        { id: 'opencode', status: 'unsupported' },
        { id: 'opencode-go', status: 'disabled' },
      ] }
    }
  }, { a, b, text })
  const panel = page.getByRole('complementary', { name: 'Context' })
  const review = panel.getByRole('button', { name: 'Review AI access' })
  const access = panel.getByRole('region', { name: 'AI access', exact: true })
  const local = panel.getByRole('group', { name: 'Local parser evidence' })
  const checks = async () => (await calls()).filter(([cmd]) => cmd === 'explanation_preflight').map(([, args]) => args)
  async function context() {
    await key('F8')
    await local.waitFor()
  }
  async function hold() {
    await page.evaluate(() => { window.holdReview = true })
    await review.press('Enter')
    await page.waitForFunction(() => !!window.releaseReview)
  }
  async function release() {
    await page.evaluate(() => {
      window.holdReview = false
      window.releaseReview()
      delete window.releaseReview
    })
  }
  t.after(() => {
    assert.deepEqual(network, [])
    assert.deepEqual(app.errors, [])
  })
  await quick(a)
  return { ...app, panel, review, access, local, checks, context, hold, release }
}
