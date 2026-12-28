import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  entryPoints: [import.meta.dirname + '/exports.ts'],
  bundle: true, format: 'esm', write: false,
})
const { namedForward, findExport } = await import('data:text/javascript;base64,' +
  Buffer.from(outputFiles[0].contents).toString('base64'))

const statement = "export { value } from '../lib/impl';\r\n"
const forward = (text, path = 'src/helper.ts', name = 'value') => namedForward(text, path, name)

test('one complete JS or TS named forward preserves the exact relative specifier', () => {
  for (const ext of ['js', 'jsx', 'mjs', 'cjs', 'ts', 'tsx', 'mts', 'CTS']) {
    assert.equal(forward(statement, 'src/helper.' + ext), '../lib/impl')
    assert.equal(forward('export{$x_2}from"./a-b/$lib.tsx"', './src/index.' + ext, '$x_2'), './a-b/$lib.tsx')
  }
  assert.equal(forward('\t export\n{\r\nvalue\v}\ffrom "./impl" ;\n'), './impl')
  assert.equal(forward(statement, 'src/helper.ts', 'Value'), undefined)
  assert.equal(findExport(statement, 'src/helper.ts', 'value'), null)
})

test('forwarding rejects aliases, type-only exports, ambiguity, lookalikes and malformed syntax', () => {
  for (const text of [
    'export * from "./impl"', 'export * as value from "./impl"', 'export { value }',
    'export { value, } from "./impl"', 'export { value, other } from "./impl"',
    'export { value as value } from "./impl"', 'export { original as value } from "./impl"',
    'export type { value } from "./impl"', 'export { type value } from "./impl"',
    'export { "value" } from "./impl"', 'export { value } from "./impl' + "'",
    'export { value } from "./impl" + extra', 'export { value } from "./impl";;',
    'export /* note */ { value } from "./impl"', '// ' + statement, '/* ' + statement + ' */',
    JSON.stringify(statement), statement + '// more', statement + statement, statement + 'export const a = 1',
    '\uFEFF' + statement, statement + '\0', statement + '\u00a0', 'export { value } from "./im\\u0070l"',
  ]) assert.equal(forward(text), undefined, text)
  for (const name of ['type', 'default', '2bad', 'café', 'bad-name', '']) {
    assert.equal(forward('export {' + name + '} from "./impl"', 'src/helper.ts', name), undefined)
  }
})

test('paths must be supported workspace scripts with a distinct safe relative destination', () => {
  for (const path of ['a.ts', '/src/helper.ts', '../src/a.ts', 'src//file.ts', 'src/a.d.ts', 'src/a.d.MTS',
    'src/a.py', 'src/a.rs', 'src/file', 'src/node_modules/a.ts', 'src\\a.ts']) {
    assert.equal(forward(statement, path), undefined, path)
  }
  for (const specifier of ['pkg', '.', '..', '/lib', '../../escape', './helper', './helper.ts', '../src/helper',
    './lib.py', './lib.d.ts', './lib?x', './lib#x', './lib//x', './node_modules/x', './.hidden', './a\\b',
    './' + 'a/'.repeat(63) + 'b', './' + 'a'.repeat(4096)]) {
    assert.equal(forward('export { value } from "' + specifier + '"'), undefined, specifier)
  }
})

test('native ASCII name and file size limits are inclusive and independent of whitespace', () => {
  for (const size of [128, 129]) {
    const name = 'x'.repeat(size)
    assert.equal(forward('export {' + name + '} from "./a"', 'src/b.js', name), size === 128 ? './a' : undefined)
  }
  const full = statement.padEnd(512 * 1024)
  assert.equal(forward(full), '../lib/impl')
  assert.equal(forward(full + ' '), undefined)
})
