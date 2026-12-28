import assert from 'node:assert/strict'

function sourceFor(ext) {
  const python = ext === 'py'
  const keyword = python ? 'def' : ext === 'rs' ? 'fn' : 'function'
  const header = name => keyword + ' ' + name + '()' + (python ? ':' : ' {')
  const close = python ? [] : ['}']
  const setup = ['    first();', '    second();', '    third();']
  return [
    header('outer'), ...setup, '    ' + header('inner'), '        work();',
    ...close.map(line => '    ' + line), '    return inner();', ...close,
    header('last'), ...setup, '    fourth();', '    return done();', ...close,
  ].join('\r\n')
}

export async function blockNavigationChecks(t, page, { mount, key, run }) {
  let id = 33500
  const state = () => page.evaluate(() => {
    const { head } = view.state.selection.main
    const block = contexts.at(-1)
    return {
      head, name: block?.name, line: block?.line, caret: view.state.doc.lineAt(head).number,
      focus: view.hasFocus ? 'editor' : document.activeElement.dataset.level,
      hidden: foldOffsets().some(([from, to]) => from <= head && head < to),
      folds: foldOffsets(), reports: [contexts.length, positions.length, locations.length],
    }
  })
  const check = async (name, line, focus) => {
    const actual = await state()
    assert.deepEqual([actual.name, actual.line, actual.caret, actual.focus, actual.hidden], [name, line, line, focus, false])
  }

  for (const ext of ['js', 'ts', 'py', 'rs']) {
    await t.test(ext + ' F6 skimming updates Context and reveals hidden declarations at levels 2 and 3', async () => {
      const source = sourceFor(ext)
      const last = ext === 'py' ? 8 : 10
      for (const level of [2, 3]) {
        const focus = String(level)
        await mount(source, 'skim.' + ext, ++id, true, level, true, false, undefined, undefined, false, undefined, undefined, true)
        await page.evaluate(() => view.focus())
        await key('F6')
        await check('outer', 1, focus)
        const first = await state()
        assert.equal(first.folds.length, 2)
        assert.equal(await page.evaluate(() => {
          const pos = view.state.doc.line(5).from + 4
          return foldOffsets().some(([from, to]) => from < pos && pos < to)
        }), true)
        await key('k')
        assert.deepEqual(await state(), first)
        await key('j')
        await check('inner', 5, focus)
        assert.deepEqual((await state()).folds, first.folds.slice(1))
        assert.equal(await page.evaluate(() => contexts.at(-1).facts[0].label), 'work')
        await key('ArrowDown')
        await check('last', last, focus)
        const end = await state()
        await key('j')
        assert.deepEqual(await state(), end)
        await key('ArrowUp')
        await check('inner', 5, focus)
        await key('k')
        await check('outer', 1, focus)
        await key('Escape')
        await check('outer', 1, 'editor')
        assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 0])
      }
    })
  }

  await t.test('Desktop skimming distinguishes adjacent declarations and clears Context on constants', async () => {
    const source = 'function one() {}function two() {}\nconst limit = 1;\nfunction three() {}'
    await mount(source, 'adjacent.ts', ++id, true, 3, true)
    await run('nextBlock')
    await check('two', 1, 'editor')
    assert.equal((await state()).head, source.indexOf('function two'))
    await run('nextBlock')
    assert.equal((await state()).caret, 2)
    assert.equal(await page.evaluate(() => contexts.at(-1)), null)
    await run('nextBlock')
    await check('three', 3, 'editor')
    const end = await state()
    await run('nextBlock')
    assert.deepEqual(await state(), end)
    await run('previousBlock')
    assert.equal(await page.evaluate(() => contexts.at(-1)), null)
    await run('previousBlock')
    await check('two', 1, 'editor')
    await run('previousBlock')
    await check('one', 1, 'editor')
  })

  await t.test('Desktop block commands focus the editor and follow unsaved symbols through keyboard undo', async () => {
    const source = sourceFor('ts')
    await mount(source, 'commands.ts', ++id, true, 2, true)
    await page.getByRole('button', { name: 'Summary', exact: true }).focus()
    await run('previousBlock')
    await check('outer', 1, 'editor')
    await run('nextBlock')
    await check('inner', 5, 'editor')
    await page.evaluate(() => {
      const from = view.state.doc.toString().indexOf('inner')
      select([[from, from + 5]])
    })
    await page.keyboard.insertText('renamed')
    await run('nextBlock')
    await check('last', 10, 'editor')
    await run('previousBlock')
    await check('renamed', 5, 'editor')
    assert.equal(await page.evaluate(() => sourceState()[0]), source.replace('inner', 'renamed'))
    await key('ControlOrMeta+z')
    await page.waitForFunction(() => contexts.at(-1)?.name === 'inner')
    await run('previousBlock')
    await check('outer', 1, 'editor')
    await run('nextBlock')
    await check('inner', 5, 'editor')
    assert.deepEqual(await page.evaluate(() => sourceState()), [source, 0, 1])
  })
}
