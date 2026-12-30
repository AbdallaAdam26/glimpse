import assert from 'node:assert/strict'
import test from 'node:test'
import { openReader } from './readerFixture.mjs'

const source = 'def first():\n    return 1\n\ndef second():\n    return 2'

for (const locked of [false, true]) {
  test('Fold all offers the inverse until folds change, read-only=' + locked, async t => {
    const { page, editor, errors } = await openReader(t, 'pair.py', source, locked)
    const tools = page.getByRole('group', { name: 'Editor actions' })
    const button = name => tools.getByRole('button', { name, exact: true })
    const fold = button('Fold all')
    const unfold = button('Unfold all')
    const rows = page.locator('.glimpse-fold')
    await button('Symbol outline').click()
    await fold.click()
    await rows.first().waitFor()
    assert.equal(await rows.count(), 2)
    assert.ok(await unfold.isVisible())
    assert.equal(await unfold.getAttribute('title'), 'Unfold all')
    await rows.first().click()
    assert.equal(await rows.count(), 1)
    await fold.click()
    await unfold.click()
    assert.equal(await rows.count(), 0)
    assert.deepEqual(await editor.locator('.cm-line').allTextContents(), source.split('\n'))
    await fold.click()
    await button('Source').click()
    assert.ok(await fold.isVisible())
    assert.deepEqual(errors, [])
  })
}
