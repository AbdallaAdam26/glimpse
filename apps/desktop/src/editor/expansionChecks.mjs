import assert from 'node:assert/strict'

export async function expansionChecks(t, page, { mount, key, run }) {
  let id = 61000
  const expand = () => run('expandSyntaxSelection')
  const shortcut = () => key('ControlOrMeta+i')
  const focus = pairs => page.evaluate(pairs => {
    view.focus()
    select(pairs)
  }, pairs)
  const snapshot = () => page.evaluate(() => {
    const { selection, doc } = view.state
    const { from, to } = selection.main
    return { text: doc.sliceString(from, to), selection: selection.toJSON(), source: sourceState(), folds: foldOffsets() }
  })

  await t.test('Syntax expansion alternates Mod-i and palette through parents and Back in locked readers', async () => {
    for (const [ext, body] of [
      ['ts', 'function f(value: number) { return work(value) }'],
      ['py', 'def f(value):\n    return work(value)'],
      ['rs', 'fn f(value: i32) { work(value); }'],
    ]) {
      const disk = body.replaceAll('\n', '\r\n')
      await mount(disk, 'test.' + ext, ++id, false, 4, false, false, undefined, undefined, true)
      const at = body.lastIndexOf('value') + 2
      await focus([[at, at]])
      const initial = await snapshot()
      await shortcut()
      const first = await snapshot()
      assert.equal(first.text, 'value', ext)
      await expand()
      const second = await snapshot()
      assert.equal(second.text, '(value)', ext)
      await shortcut()
      assert.deepEqual((await snapshot()).text, 'work(value)', ext)
      assert.deepEqual((await snapshot()).source, [disk, 0, 0])
      for (const prior of [second, first, initial]) {
        await run('back')
        assert.deepEqual(await snapshot(), prior, ext)
      }
    }
  })

  await t.test('Syntax expansion reveals only intersecting folds and keeps reversed history and undo', async () => {
    const text = 'function pick() {\n  work(\n    "🌿"\n  )\n}\nfunction other() {\n  next()\n}'
    for (const invoke of [shortcut, expand]) {
      await mount(text, 'pick.js', ++id, false, 4)
      const at = text.indexOf('work')
      await page.evaluate(() => view.dispatch({ changes: { from: view.state.doc.length, insert: '\n' } }))
      await focus([[at + 4, at]])
      await page.evaluate(() => {
        const line = n => view.state.doc.line(n)
        setFold(line(2).to, line(4).from)
        setFold(line(6).to, line(8).from)
      })
      const before = await snapshot()
      assert.equal(before.folds.length, 2)
      await invoke()
      const after = await snapshot()
      assert.equal(after.text, 'work(\n    "🌿"\n  )')
      assert.deepEqual(after.folds, before.folds.slice(1))
      assert.deepEqual(after.source, [text + '\n', 1, 0])
      await run('back')
      assert.deepEqual((await snapshot()).selection, before.selection)
      await run('forward')
      assert.deepEqual(await snapshot(), after)
      await run('undo')
      assert.deepEqual((await snapshot()).source, [text, 0, 1])
    }
  })

  await t.test('Syntax expansion waits for composition to end and resumes the reader from Outline', async () => {
    await mount('function demo() { return work(value) }', 'test.ts', ++id, false, 4)
    await focus([[10, 10]])
    const before = await snapshot()
    assert.ok(await page.evaluate(() => {
      view.contentDOM.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
      return view.compositionStarted
    }))
    await expand()
    await page.evaluate(() => {
      view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'i', code: 'KeyI', isComposing: true, bubbles: true, cancelable: true,
        metaKey: navigator.platform.startsWith('Mac'), ctrlKey: !navigator.platform.startsWith('Mac'),
      }))
      view.contentDOM.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }))
    })
    assert.deepEqual(await snapshot(), before)
    await run('outline')
    await expand()
    assert.equal((await snapshot()).text, 'demo')
    assert.equal(await page.evaluate(() => view.hasFocus), true)
  })

  await t.test('Syntax expansion preserves default multicursor behavior and rejects stale or unsupported targets', async () => {
    const text = 'alpha(beta)'
    await mount(text, 'test.js', ++id, false, 4)
    await focus([[2, 2], [8, 8]])
    const before = await snapshot()
    await expand()
    assert.deepEqual(await snapshot(), before)
    await shortcut()
    assert.deepEqual((await snapshot()).selection.ranges, [{ anchor: 0, head: 5 }, { anchor: 6, head: 10 }])
    for (const edit of [false, true]) {
      await focus([[2, 2]])
      assert.ok(await page.evaluate(edit => {
        const apply = expandSyntaxSelection(view.state, 'test.js')
        if (edit) view.dispatch({ changes: { from: 0, insert: 'x' } })
        else select([[4, 4]])
        const state = view.state
        apply(view)
        return state === view.state
      }, edit))
    }
    await focus([[0, text.length + 1]])
    assert.equal(await page.evaluate(() => !!expandSyntaxSelection(view.state, 'test.js')), false)
    await mount(text, 'test.txt', ++id, false, 4)
    await focus([[2, 2]])
    const plain = await snapshot()
    await expand()
    await shortcut()
    assert.deepEqual(await snapshot(), plain)
  })
}
