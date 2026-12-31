import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { launch } from './fixture.mjs'

const settings = { defaultLevel: 4, fontSize: 14, explainStyle:'visual' }

test('expiration flow joins validation failures and links each decision to its source', async t => {
  const code = await readFile('../../tests/fixtures/reader/session.ts', 'utf8')
  const { page, editor, key, errors } = await launch(t, code, 1220, settings)
  await editor.locator('.cm-line').nth(5).click({position:{x:45,y:8}})
  await key('F8')
  const tree = page.getByRole('group',{name:'Decision flow for validateSession'})
  await tree.waitFor()
  assert.equal(await tree.locator('[data-node=check]').count(),3)
  assert.equal(await tree.locator('[data-node=negative]').count(),1)
  await tree.getByRole('button',{name:'Numeric expiry?',exact:true}).click()
  await editor.locator('.cm-activeLine').filter({hasText:'expiresAt'}).waitFor()
  assert.equal(await tree.locator('.visual-caption small').innerText(),'L9–11')
  await tree.getByRole('button',{name:'Still active?',exact:true}).click()
  await editor.locator('.cm-activeLine').filter({hasText:'expiry > now'}).waitFor()
  assert.deepEqual(errors, [])
})

test('ordinary guards preserve distinct exits without assigning a session meaning', async t => {
  const { page, key, errors } = await launch(t, 'function read(key) {\n  if (!key) return null\n  return lookup(key)\n}', 320, settings)
  await key('F8')
  const tree = page.locator('.visual-map')
  await tree.waitFor()
  assert.equal(await tree.locator('[data-node=result]').count(),2)
  assert.equal(await tree.locator('[data-node=negative]').count(),0)
  assert.ok(await tree.evaluate(el=>el.scrollWidth<=el.clientWidth))
  assert.deepEqual(errors, [])
})
