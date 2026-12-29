import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const gap = ' '.repeat(180)

for (const [form, parts] of [
  ['guard', ['if (ready)', 'return accepted;', 'throw failed;']],
  ['ternary', ['return ready', '? accepted', ': failed;']],
]) {
  test(form + ' excerpts ignore earlier comment matches for the condition and both exits', async t => {
    const decoy = '/* 🌙 ' + parts.join(' ') + ' */'
    const row = decoy + gap + parts.join(' '.repeat(26)) + gap
    const text = ['function pick(ready) {', row, '}'].join('\r\n')
    const { page, key, click, errors } = await openReader(t, '/demo/pick.ts', text)
    await key('F8')
    await click('Diagram')
    const flow = page.getByRole('region', { name: 'Branch flow for pick' })
    const details = flow.getByRole('region', { name: 'Branch details at line 2' })
    for (const [index, part] of parts.entries()) {
      await flow.locator('.flow-node').nth(index).press('Enter')
      const excerpt = await details.locator('code').textContent()
      assert.ok(excerpt.trimStart().startsWith(part), excerpt)
      assert.ok(row.includes(excerpt) && excerpt.length <= 160)
    }
    assert.deepEqual(errors, [])
  })
}

test('Flow preserves a complete 160-unit row and clips a 161-unit row at the cited exit', async t => {
  const guard = '  if (ready) return accepted;'.padEnd(160)
  const fallback = 'throw failed;'.padStart(161)
  const text = ['function pick(ready) {', guard, fallback, '}'].join('\n')
  const { page, key, click, errors } = await openReader(t, '/demo/pick.js', text)
  await key('F8')
  await click('Diagram')
  const flow = page.getByRole('region', { name: 'Branch flow for pick' })
  const code = flow.locator('.branch-details code')
  await flow.locator('.flow-node').first().press('Enter')
  assert.equal(await code.textContent(), guard)
  await key('End')
  await key('Enter')
  assert.equal(await code.textContent(), fallback.slice(1))
  assert.deepEqual(errors, [])
})
