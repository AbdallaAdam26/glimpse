import assert from 'node:assert/strict'
import { rustWorkspaceCallerChecks } from './rustWorkspaceCallerChecks.mjs'
import { pythonWorkspaceCallerChecks } from './pythonWorkspaceCallerChecks.mjs'

export async function workspaceCallerChecks(t, page, mount) {
  let key = 940
  const target = async (text, path = '/Users/example/Source Files/lib.ts', line = 1) => {
    await mount(text, path, ++key, false, 2, true)
    await page.evaluate(line => jump({ line, requestId: line }), line)
    const block = await page.evaluate(() => contexts.at(-1))
    assert.ok(block, text)
    return page.evaluate(args => namedExport(...args), [text, path, block])
  }
  const scan = (text, path = 'src/main.ts', exported = 'run') =>
    page.evaluate(args => importedCalls(...args), [text, path, exported])
  const header = 'import { run as exec } from "../lib"'
  await pythonWorkspaceCallerChecks(t, page, target, scan)
  await rustWorkspaceCallerChecks(t, page, target, scan)

  await t.test('caller rechecks reject moved, rebound and shadowed sites even with identical call spelling', async () => {
    for (const [file, specifier, local, declaration, owner, end] of [
      ['client.js', './helper', 'exec', 'import { run as exec } from "./helper"', 'function start() {', '}'],
      ['client.ts', './helper', 'exec', 'import { run as exec } from "./helper"', 'function start() {', '}'],
      ['client.py', '.helper', 'exec', 'from .helper import run as exec', 'def start():', ''],
      ['main.rs', 'self::helper', 'run', 'mod helper; use self::helper::run;', 'fn start() {', '}'],
    ]) {
      const prefix = '    "🌿";\t'
      const text = [declaration, owner, prefix + local + '();', end].join('\r\n')
      const site = { specifier, exported: 'run', local, line: 3, column: prefix.length + 1 }
      const check = (source, changes = {}) => page.evaluate(args => hasCallerSite(...args),
        [source, 'src/' + file, { ...site, ...changes }])
      assert.equal(await check(text), true, file)
      assert.equal(await check(text.replaceAll('helper', 'second')), false, file)
      assert.equal(await check(text.replace('start()', file === 'main.rs' ? 'start(run: fn())' : 'start(exec)')), false, file)
      assert.equal(await check('\n' + text), false, file)
      assert.equal(await check(text.replace(prefix, prefix + ' ')), false, file)
      assert.equal(await check(text.replace(local + '();', local + ';')), false, file)
      assert.equal(await check(text, { exported: 'other' }), false, file)
      assert.equal(await check(text, { local: 'other' }), false, file)
      if (local === 'exec') assert.equal(await check(text.replace('run as exec', 'newFn as exec')), false, file)
    }
  })

  await t.test('caller rechecks only accept verified sites within the existing scan budget', async () => {
    const text = header + '\nexec()'.repeat(129)
    const check = (source, line) => page.evaluate(args => hasCallerSite(...args), [source, 'src/main.ts',
      { specifier: '../lib', exported: 'run', local: 'exec', line, column: 1 }])
    assert.equal(await check(text, 129), true)
    assert.equal(await check(text, 130), false)
    assert.equal(await check(text + '\nfunction broken(', 2), false)
    assert.equal(await check(text + ' '.repeat(256000), 2), false)
  })

  await t.test('workspace target matches a direct exported function or const in the active block', async () => {
    assert.equal(await target('export async function run() {\r\n  return 1\r}', undefined, 2), 'run')
    assert.equal(await target('export const run = () => <section/>;', 'C:\\work\\ui.tsx'), 'run')
    assert.equal(await target('export const run = function named() { return 1 }', 'lib.mjs'), 'run')
    const text = 'export function run() { return 1 }'
    assert.equal(await target(text), 'run')
    const block = await page.evaluate(() => contexts.at(-1))
    for (const changed of [text.replace('()', '(input)'), ' ' + text, text + '\nexport {x as run} from "./other"',
      text + '\nexport {x as "run"} from "./other"', text + '\nfunction broken(', text + '\nrun = next', text + '\nconst run = 2']) {
      assert.equal(await page.evaluate(args => namedExport(...args), [changed, '/abs/lib.ts', block]), undefined)
    }
  })

  await t.test('workspace targets exclude methods, nested functions, indirect and default exports', async () => {
    for (const text of ['export default function run() {}', 'function run() {}\nexport {run}',
      'function run() {}\nexport {run as other}', 'export let run = () => 1']) {
      assert.equal(await target(text), undefined, text)
    }
    assert.equal(await target('export class C {\n run() {}\n}', undefined, 2), undefined)
    assert.equal(await target('export function run() {\n function run() {}\n}', undefined, 2), undefined)
  })

  await t.test('workspace calls track aliases, named bindings, generics and UTF-16 callee positions', async () => {
    const text = header + '\r\nimport {run} from "./other.js"\r"🌿";\texec<T>(); exec();\nconst v = <p>{run()}</p>'
    assert.deepEqual(await scan(text, 'src/app.tsx'), { partial: false, calls: [
      { specifier: '../lib', local: 'exec', line: 3, column: 7 },
      { specifier: '../lib', local: 'exec', line: 3, column: 18 },
      { specifier: './other.js', local: 'run', line: 4, column: 15 },
    ] })
    assert.deepEqual((await scan('import {run} from "./io"; run()', 'main.jsx')).calls,
      [{ specifier: './io', local: 'run', line: 1, column: 27 }])
  })

  await t.test('workspace calls reject shadows and indirect references while keeping unrelated scopes', async () => {
    const text = [header, 'function a(exec){exec()}', 'function b(){const {exec}=obj; exec()}',
      'function c(){exec(); function exec(){}}', 'const nested = exec => () => exec()',
      'function d(){try {} catch(exec){exec()}}', 'const f = function exec(){exec()}',
      'obj.exec(); exec.call(obj); new exec(); pass(exec); const alias = exec; alias()',
      'const label = "exec()"; // exec()', 'function real(){ return exec() }'].join('\n')
    assert.deepEqual(await scan(text), { partial: false, calls: [
      { specifier: '../lib', local: 'exec', line: 10, column: 25 },
    ] })
    const enumScope = await scan(header + '\nenum E { exec, value = exec() }\nexec()')
    assert.deepEqual(enumScope.calls, [{ specifier: '../lib', local: 'exec', line: 3, column: 1 }])
    assert.equal(enumScope.partial, true)
    for (const decl of ['import exec from "./lib"', 'import {default as exec} from "./lib"',
      'import type {run as exec} from "./lib"', 'import {type run as exec} from "./lib"',
      'import * as exec from "./lib"', 'import {run as exec} from "pkg"', 'export {run as exec} from "./lib"',
      'import {run as exec} from "./lib?raw"', header + '; const exec = x',
      header + '; import {other as exec} from "./other"', header + '; exec = other']) {
      assert.deepEqual((await scan(decl + '\nexec()')).calls, [], decl)
    }
  })

  await t.test('workspace scans fail closed on malformed files and report bounded output', async () => {
    for (const text of [header + '\nexec(); function broken(', header + '\nexec();\0', header + ' '.repeat(256000)]) {
      assert.deepEqual(await scan(text), { calls: [], partial: true })
    }
    const large = await scan(header + '\nexec()'.repeat(140))
    assert.equal(large.partial, true)
    assert.equal(large.calls.length, 128)
    assert.equal(large.calls.at(-1).line, 129)
  })
}
