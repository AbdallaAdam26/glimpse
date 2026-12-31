import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'

const { outputFiles } = await build({
  entryPoints: ['src/explain/editorialGuide.ts'], bundle: true, write: false, format: 'esm', platform: 'node',
})
const { editorialGuide } = await import('data:text/javascript;base64,' +
  Buffer.from(outputFiles[0].contents).toString('base64'))

const block = { name: 'validateSession', facts: [{ kind: 'call', label: 'readCache', line: 7 }] }
const expiry = [7, 8, 11, 12]

test('only a verified expiry example gets a timeline and a linked time comparison', () => {
  const guide = editorialGuide(block, expiry)
  assert.equal(guide.title, 'Is the saved session still valid?')
  assert.equal(guide.timeline, true)
  assert.deepEqual(guide.steps.map(step => [step.line, step.end ?? step.line]), [[7, 7], [8, 11], [12, 12]])
  assert.match(guide.steps[2].detail, /exact expiration time/)
  assert.equal(editorialGuide(block).timeline, undefined)
  assert.equal(editorialGuide({ ...block, partial: true }, expiry).steps, undefined)
  assert.doesNotMatch(JSON.stringify(editorialGuide({ ...block, name: 'verify', facts: [] }, expiry)), /session|cache/i)
})

test('source-linked alternatives preserve the order and distinguish returns from errors', () => {
  const branchFlow = {
    guards: [
      { condition: 'count < 0', line: 3, exit: { kind: 'throw', label: 'throw new Error()', line: 4 } },
      { condition: 'count === 0', line: 5, exit: { kind: 'return', label: 'return null', line: 5 } },
    ],
    fallback: { kind: 'return', label: 'return lookup(count)', line: 6 },
  }
  const guide = editorialGuide({ ...block, branchFlow })
  assert.equal(guide.branches, true)
  assert.deepEqual(guide.steps.map(step => step.title), ['If count is less than 0', 'If count strictly equals 0', 'Otherwise'])
  assert.deepEqual(guide.steps.map(step => step.detail), ['Raises an error.', 'Returns null.', 'Returns the result of lookup.'])
  assert.deepEqual(guide.steps.map(step => step.line), [3, 5, 6])
})

test('a simple return needs only the summary and unknown code keeps the documentation', () => {
  const guide = editorialGuide({ facts: [], summary: { text: 'Returns x.' } })
  assert.equal(guide.intro, 'Returns x.')
  assert.equal(guide.steps.length, 0)
  assert.equal(editorialGuide({ facts: [], documentation: 'Save the report.' }).intro, 'Save the report.')
})
