import assert from 'node:assert/strict'

export async function assertCleanReadOnly(editor, expected) {
  const bar = editor.page().locator('.filebar')
  assert.ok(await bar.getByRole('button', { name: 'Read-only · Enable editing', exact: true }).isVisible())
  assert.equal(await editor.getAttribute('contenteditable'), 'false')
  assert.equal(await bar.getByRole('status').textContent(), '')
  assert.equal(await bar.locator('.file-mark').getAttribute('data-dirty'), null)
  const text = await editor.evaluate(async node => {
    const url = performance.getEntriesByType('resource').find(entry => entry.name.includes('@codemirror_view.js')).name
    const { EditorView } = await import(url)
    return EditorView.findFromDOM(node).state.doc.toString()
  })
  assert.equal(text, expected)
}
