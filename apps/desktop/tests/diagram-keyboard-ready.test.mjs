import assert from 'node:assert/strict'
import test from 'node:test'
import { focused, sample } from './sampleFixture.mjs'

async function delayedPath(t, width) {
  const { page, panel, summaries, click, key, errors, requests } = await sample(t, width)
  await summaries.first().press('Enter')
  await panel.getByRole('button', { name: 'Show requireAuth at line 1' }).waitFor()
  await click('Diagram')
  const pending = Promise.withResolvers()
  await page.route(/\/src\/editor\/callPath\.ts(?:\?|$)/, route => pending.resolve(route))
  await click('Call path')
  await key('Tab')
  await key('Tab')
  const graph = panel.getByRole('region', { name: 'Call path for requireAuth' })
  const root = graph.getByRole('button', { name: 'Go to definition of requireAuth at line 1' })
  await graph.getByText('Reading local calls…').waitFor()
  const ready = async () => {
    await (await pending.promise).continue()
    await root.waitFor()
    assert.deepEqual(await requests(), [])
    assert.deepEqual(errors, [])
  }
  return { graph, root, ready, key, panel }
}

test('immediate Tab entry reaches the root when the requested call path arrives', async t => {
  const { graph, root, ready, key, panel } = await delayedPath(t, 320)
  await ready()
  assert.ok(await focused(root))
  await key('Shift+Tab')
  assert.ok(await focused(panel.getByRole('button', { name: 'Flow', exact: true })))
  await key('Tab')
  assert.ok(await focused(root))
  await key('ArrowDown')
  assert.ok(await focused(graph.getByRole('button', { name: 'Go to definition of validateSession at line 6' })))
})

test('a late call path leaves focus alone after tabbing back to the choices', async t => {
  const { graph, ready, key, panel } = await delayedPath(t, 1100)
  assert.ok(await focused(graph))
  await key('Shift+Tab')
  const flow = panel.getByRole('button', { name: 'Flow', exact: true })
  assert.ok(await focused(flow))
  await ready()
  assert.ok(await focused(flow))
})

test('Tab can leave a pending graph without being pulled back when nodes mount', async t => {
  const { graph, ready, key } = await delayedPath(t, 320)
  assert.ok(await focused(graph))
  await key('Tab')
  const outside = () => graph.evaluate(el => !el.contains(document.activeElement))
  assert.ok(await outside())
  await ready()
  assert.ok(await outside())
})
