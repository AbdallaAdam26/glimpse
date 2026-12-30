import assert from 'node:assert/strict'
import { workspace } from './explanationFixture.mjs'

export const first = 'function first() {\n  return 42\n}'
const sample = first.replaceAll('\n', '\r\n') + '\r\nfunction second() { return 7 }'
export const sessionId = '00000000-0000-4000-8000-000000000001'

export const attempt = n => '10000000-0000-4000-8000-' + String(n).padStart(12, '0')

export async function goWorkspace(t, connected = false, text = sample) {
  const app = await workspace(t, text)
  const { page, access } = app
  await page.evaluate(({ connected, sessionId }) => {
    window.go = { connected, calls: [], replies: [], attempts: 0 }
    const invoke = window.__TAURI_INTERNALS__.invoke
    window.__TAURI_INTERNALS__.invoke = async (cmd, args) => {
      if (!cmd.startsWith('go_')) return invoke(cmd, args)
      const status = () => ({
        connected: go.connected, sessionId: go.connected ? sessionId : null,
        ...(go.connected && go.cli ? { route: 'cli' } : {}),
      })
      if (cmd === 'go_begin') {
        go.calls.push([cmd, args])
        const id = '10000000-0000-4000-8000-' + String(++go.attempts).padStart(12, '0')
        if (go.delayBegin) await new Promise(resolve => { go.releaseBegin = resolve })
        return id
      }
      if (cmd === 'go_connect' || cmd === 'go_connect_cli') {
        if (cmd === 'go_connect_cli') go.calls.push([cmd, args])
        else go.calls.push([cmd, Object.keys(args).sort(), args.key === 'fixture', args.billingAcknowledged, args.attemptId])
        if (go.fail) throw go.fail
        if (go.hold) return new Promise(resolve => { go.done = resolve })
        go.cli = cmd === 'go_connect_cli'
        go.owner = args.attemptId
        go.connected = true
        return status()
      }
      go.calls.push([cmd, args])
      if (cmd === 'go_status') return go.status ?? status()
      if (cmd === 'go_disconnect') {
        if (!args?.attemptId || args.attemptId === go.owner) go.connected = false
        return
      }
      if (cmd === 'go_cancel') return
      if (cmd !== 'go_explain') throw 'unexpected'
      const { source, firstLine, complete, ...target } = args.selection
      const from = target.from + source.indexOf('return')
      const answer = JSON.stringify({ ...target, behavior: { text: 'Returns <img> as text.', from, to: from + 6 },
        strengths: [{ text: 'Uses a literal.', from, to: from + 8 }], tradeoffs: [] })
      return new Promise((resolve, reject) => go.replies.push({ resolve, reject, answer }))
    }
  }, { connected, sessionId })
  const summary = access.locator('.go-details > summary')
  const button = name => access.getByRole('button', { name, exact: true })
  const approve = access.getByRole('checkbox', { name: /workspace permission/ })
  const calls = () => page.evaluate(() => go.calls)
  async function send(name = 'Send selection') {
    assert.ok(await button(name).isDisabled())
    await approve.press('Space')
    await button(name).press('Enter')
    await button('Cancel').waitFor()
  }
  return { ...app, summary, button, approve, calls, send }
}

export async function setup(t, connected = true, text = sample) {
  const app = await goWorkspace(t, connected, text)
  await app.context()
  await app.review.press('Enter')
  await app.summary.waitFor()
  assert.deepEqual(await app.calls(), [])
  return app
}

export async function connectCli(panel) {
  await panel.getByRole('radio', { name: 'Local CLI' }).check()
  assert.equal(await panel.locator('input[type=password]').count(), 0)
  const archive = panel.getByLabel(/local transcript retention/)
  const billing = panel.getByLabel(/extra charges/)
  const connect = panel.getByRole('button', { name: 'Connect local CLI' })
  assert.equal(await archive.isChecked(), false)
  assert.equal(await billing.isChecked(), false)
  assert.match(await panel.innerText(), /archived transcript.*source.*reply/)
  assert.match(await panel.innerText(), /Use balance.*charge beyond/)
  await archive.press('Space')
  assert.ok(await connect.isDisabled())
  await billing.press('Space')
  await archive.press('Space')
  assert.ok(await connect.isDisabled())
  await archive.press('Space')
  await connect.press('Enter')
}
