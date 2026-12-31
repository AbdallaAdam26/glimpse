import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { build } from 'esbuild'
import { launch } from './fixture.mjs'

const { outputFiles } = await build({
  entryPoints: ['src/explain/exampleModel.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
})
const { exampleFor, compare } = await import('data:text/javascript;base64,' +
  Buffer.from(outputFiles[0].contents).toString('base64'))
const code = await readFile('../../tests/fixtures/reader/session.ts', 'utf8')
const session = code.split('\n\n')[1]
function detect(text, overrides = {}) {
  const endLine = text.split('\n').length
  const range = {kind:'block', from:0, to:text.length, line:1, endLine}
  return exampleFor('example.ts',text,{...range,kind:'function',sourceRanges:[range],...overrides})
}

test('expiry model follows structure, refuses changed guards, and never evaluates user calls', () => {
  const renamed = session.replaceAll('session','result').replace('validateSession','check')
  assert.deepEqual(detect(renamed).lines, [2,3,6,7])
  for (const mutation of [session.replace('> now','>= now'), session.replace('!== "number"', '=== "number"'),
    session.replace('return false','return true'), session.replace('const expiry', 'doWork(); const expiry'),
    session.replace('readCache(cache, key)','readCache(execute(), key)'), session.replace('typeof session', 'typeofsession')]) {
    assert.equal(detect(mutation), undefined)
  }
  assert.equal(detect(session,{partial:true}), undefined)
})

test('only verified numeric predicates receive a comparison model', () => {
  for (const op of ['>', '<', '>=', '<=']) {
    const model = detect('export function score(x: number) { return x ' + op + ' 60; }')
    assert.equal(model.kind, 'comparison')
    assert.equal(model.right, 60)
    assert.equal(compare(model.operator,60,60), op.includes('='))
  }
  assert.equal(detect('function f(x,y){return x < y}').right,'y')
  for (const bad of ['function f(x:string){return x > 0}', 'function f(x){return x > process()}',
    'function f(x){return x > threshold}', 'function* f(x){return x > 0}', 'function f(x){return x + 1 > 2}']) {
    assert.equal(detect(bad), undefined)
  }
})

test('the session example handles exact expiry, missing data and reset without changing the editor', async t => {
  const { page, editor, key, errors } = await launch(t,code,1120,{defaultLevel:4,fontSize:14,explainStyle:'interactive'})
  await page.setViewportSize({width:1120,height:850})
  await editor.locator('.cm-line').nth(5).click({position:{x:35,y:9}})
  await key('F8')
  const group = page.getByRole('group',{name:'Simulated example'})
  await group.waitFor()
  const before = await editor.innerText()
  const clock = group.getByRole('slider')
  const status = group.getByRole('status')
  assert.match(await status.innerText(), /15 more minutes/)
  for (let i = 0; i < 15; i++) await clock.press('ArrowRight')
  assert.match(await status.innerText(), /Session expired/)
  await clock.press('ArrowLeft')
  assert.match(await status.innerText(), /1 more minute/)
  await group.getByRole('switch').click()
  assert.ok(await clock.isDisabled())
  assert.match(await status.innerText(), /No session found/)
  await group.getByRole('button',{name:'Reset example'}).click()
  assert.equal(await clock.inputValue(),'15')
  assert.ok(await clock.isEnabled())
  assert.equal(await editor.innerText(),before)
  assert.deepEqual(errors,[])
})

test('numeric examples use the literal threshold and respect an inclusive boundary', async t => {
  const { page, key, errors } = await launch(t, 'function qualifies(age: number) { return age >= 18 }',
    1120, {defaultLevel:4,fontSize:14,explainStyle:'interactive'})
  await key('F8')
  const group = page.getByRole('group',{name:'Simulated example'})
  const slider = group.getByRole('slider',{name:'age'})
  assert.match(await group.getByRole('status').innerText(), /Returns false/)
  for (let i = 0; i < 25; i++) await slider.press('ArrowRight')
  assert.equal(await slider.inputValue(),'18')
  assert.match(await group.getByRole('status').innerText(), /Returns true/)
  assert.deepEqual(errors,[])
})
