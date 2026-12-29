import assert from 'node:assert/strict'

export async function pythonMatchChecks(t, page, { open, current, at, click }) {
  await t.test('Python match preserves literal spelling, docstring and separate exit lines in folded methods', async () => {
    const rows = ['class Box:', '    @staticmethod', '    def pick(clé):', '        """Read."""',
      '        match clé:', '            case "🌿":', '                return leaf()', "            case '': return None",
      '            # case _: return 0', '            case _:', '                raise Missing(clé)']
    await open(rows.join('\r\n'), 'box.py', 2)
    const block = await at(2)
    assert.deepEqual(block.branchFlow, {
      form: 'pythonMatch', subject: 'clé',
      guards: [
        { condition: '"🌿"', line: 6, exit: { kind: 'return', line: 7, label: 'return leaf()' } },
        { condition: "''", line: 8, exit: { kind: 'return', line: 8, label: 'return None' } },
      ],
      fallback: { kind: 'throw', line: 11, label: 'raise Missing(clé)' },
    })
    assert.deepEqual(block.summary, { text: 'Matches clé against 2 literals and raises if none match.', line: 5 })
    assert.equal(block.documentation, 'Read.')
    assert.ok(await page.evaluate(() => foldCount() > 0))
    await click('Source')
    assert.deepEqual((await current()).branchFlow, block.branchFlow)
  })

  const source = (cases, subject = 'n') => ['def pick(n):', '    match ' + subject + ':',
    ...cases.map(entry => '        case ' + entry)].join('\n')

  await t.test('Python match keeps large integers distinct and anchors keywords on long UTF-16 lines', async () => {
    const cases = ['0: return 1', '1: return 2', '9007199254740992: return 3', '9007199254740993: raise Missing()', '_: return None']
    await open(source(cases))
    const block = await current()
    assert.deepEqual(block.branchFlow.guards.map(g => g.condition), cases.slice(0, 4).map(c => c.split(':')[0]))
    assert.deepEqual(block.summary, { text: 'Matches n against 4 literals and returns None if none match.', line: 2 })
    await open(source(['0: return 1', '_: return fallback(n)']))
    assert.deepEqual((await current()).summary, {
      text: 'Matches n against 1 literal and returns the result of fallback if none match.', line: 2,
    })
    const text = source(['"🌿 return":' + ' '.repeat(170) + 'return 1', '_:' + ' '.repeat(170) + 'raise Missing()'])
    await open(text)
    const { guards, fallback } = (await current()).branchFlow
    assert.equal(guards[0].column, 8)
    assert.equal(guards[0].exit.column, text.split('\n')[2].lastIndexOf('return'))
    assert.equal(fallback.column, text.split('\n')[3].indexOf('raise'))
  })

  await t.test('Python match rejects captures, complex patterns, guards, ambiguous exits and incomplete evidence', async () => {
    const first = '1: return 1'
    const last = '_: return 0'
    const valid = source([first, last])
    for (const text of [
      ...[[first], [last], [first, last, last], [last, first], [first, 'other: return 2'],
        [first, '_ if ok: return 0'], [first, first, last], ['"a": return 1', "'a': return 2", last],
        [first, '"1": return 2', last], [...[1, 2, 3, 4, 5].map(n => n + ': return n'), last],
        ...['x', '1 if ok', '1 as x', '1 | 2', '1,', 'Point(x)', '[x]', '(1)', 'True', 'None', '-1', '01',
          '0x1', '1.5', 'r"a"', 'b"a"', '"a\\n"', '"' + 'x'.repeat(100) + '"'].map(p => [p + ': return 2', last]),
        ...['pass', 'raise', 'raise E from err', 'return x if test else y', 'return lambda: x',
          'return ...', 'return x; return y', 'return bad(', 'return x\n            return y'].map(e => [first, '_: ' + e]),
      ].map(cases => source(cases)),
      ...['obj.n', 'get()', '(n)', 'n, m'].map(name => source([first, last], name)),
      valid.replace('match', ' '.repeat(4100) + 'match'),
      valid + '\n    return 1', valid + '\ndef broken(', valid.replace('match', 'log()\n    match'),
      valid.replace('match', '"""' + 'x'.repeat(801) + '"""\n    match'),
    ]) {
      await open(text)
      const block = await current()
      assert.equal(block?.branchFlow, undefined, text.slice(0, 110))
      assert.equal(block?.summary, undefined, text.slice(0, 110))
    }
    await open(valid, 'pick.pyi')
    assert.equal((await current()).branchFlow, undefined)
  })

  await t.test('Python match clears stale cases on edits and restores the fallback on undo', async () => {
    await open(source(['1: return one', '_: return zero']))
    const before = await current()
    assert.ok(before.branchFlow)
    await page.evaluate(() => {
      const from = view.state.doc.toString().indexOf('_:')
      view.dispatch({ changes: { from, to: from + 1, insert: 'capture' } })
    })
    assert.equal((await current()).branchFlow, undefined)
    assert.equal((await current()).summary, undefined)
    await click('Undo')
    assert.deepEqual((await current()).branchFlow, before.branchFlow)
    assert.deepEqual((await current()).summary, before.summary)
  })
}
