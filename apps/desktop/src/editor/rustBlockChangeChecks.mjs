import assert from 'node:assert/strict'

export async function rustBlockChangeChecks(t, page, mount) {
  let id = 6900
  const path = '/work/src/lib.rs'
  const open = async (text, needle, withBody = true) => {
    await mount(text, path, ++id, false, 2, true)
    await page.evaluate(needle => {
      const pos = view.state.doc.toString().indexOf(needle)
      if (pos < 0) throw Error(needle)
      select([[pos, pos]])
    }, needle)
    if (withBody) await page.waitForFunction(() => contexts.at(-1) != null)
    return page.evaluate(({ path, text }) => {
      const block = contexts.at(-1)
      window.compareRust = (original, current = text, snapshot = block) => blockChanges(path, original, current, snapshot)
      return block
    }, { path, text })
  }
  const compare = before => page.evaluate(source => compareRust(source), before)
  const call = (label, line = 1) => ({ kind: 'call', label, line })

  await t.test('Rust Since last save compares moved attributed methods by module and impl with exact evidence lines', async () => {
    const current = [
      'mod api {', '    impl Other { fn 取得() { unrelated(); } }', '    impl Café {',
      '        /// 🌿', '        #[inline]', '        pub async fn 取得() {', '            ping();',
      '            ping();', '            if ready() { return; }', '            fresh().await;', '        }',
      '    }', '}',
    ].join('\r\n')
    const before = [
      'mod api {', '    impl Café {', '        #[cold]', '        pub async fn 取得() {',
      '            old();', '            ping();', '            old();', '        }', '    }',
      '    impl Other { fn 取得() { noise(); } }', '}',
    ].join('\r')
    const block = await open(current, '#[inline]')
    assert.equal(block.kind, 'method')
    assert.equal(block.line, 6)
    assert.equal(block.sourceRanges[0].line, 5)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await compare(before), {
      added: [call('ping', 8), { kind: 'guard', label: 'if ready()', line: 9 }, call('ready', 9),
        { kind: 'return', label: 'return', line: 9 }, call('fresh', 10), { kind: 'await', label: '.await', line: 10 }],
      removed: [call('old', 5), call('old', 7)],
    })
    assert.deepEqual(await compare('\n' + current.replace('#[inline]', '#[cold]')), { added: [], removed: [] })
    for (const rename of [['Café', 'Cafe'], ['api', 'util'], ['取得', 'renamed']]) {
      assert.equal(await compare(before.replace(...rename)), null)
    }
    assert.deepEqual(await page.evaluate(() => changes), [])
  })

  await t.test('Rust trait defaults, trait impls, generic targets and inherent methods have separate identities', async () => {
    const method = 'fn read(&self) { fresh(); }'
    const wrap = owner => owner + ' { ' + method + ' }'
    const owners = ['trait Read', 'impl Read for A', 'impl Other for A', 'impl Read for B', 'impl A',
      'impl Wrap<u8>', 'impl Wrap<u16>', 'impl<T> crate::Cache<T>']
    const before = owners.map((owner, i) => wrap(owner).replace('fresh()', 'old' + i + '()')).join('\n')
    for (const [i, owner] of owners.entries()) {
      const current = wrap(owner)
      assert.equal((await open(current, 'fn read')).kind, 'method')
      assert.deepEqual(await compare(before), { added: [call('fresh')], removed: [call('old' + i, i + 1)] })
      assert.equal(await compare(before.replace(before.split('\n')[i], '')), null)
    }
    await open(wrap('impl A'), 'fn read')
    assert.deepEqual(await compare('impl A { fn other() {} }\n' + wrap('impl A')), { added: [], removed: [] })
    assert.equal(await compare(wrap('impl A') + '\n' + wrap('impl A')), null)
    assert.equal(await open('trait Read { fn read(&self); }', 'fn read', false), null)
  })

  await t.test('Rust nested and module functions reject repeated or changed parents and skip nested evidence', async () => {
    const text = 'mod work { fn outer() { fn local() { after(); } keep(); } }'
    const before = text.replace('after()', 'prior()')
    await open(text, 'fn local')
    assert.deepEqual(await compare(before), { added: [call('after')], removed: [call('prior')] })
    for (const source of [before.replace('outer', 'other'), before.replace('work', 'other'),
      before.replace('fn outer', 'fn outer() {} fn outer'), before + ' mod work {}',
      before.replace('fn local', 'fn r#local() {} fn local'), before.replace('fn local', 'fn local() {} fn local')]) {
      assert.equal(await compare(source), null)
    }
    await open(text, 'fn outer')
    assert.deepEqual(await compare(before), { added: [], removed: [] })
    await open('fn r#read() { new_call(); }', 'r#read')
    assert.deepEqual(await compare('fn r#read() { old_call(); }'), { added: [call('new_call')], removed: [call('old_call')] })
  })

  await t.test('Rust comparisons reject stale edits, duplicates, unsupported impls and incomplete evidence on either side', async () => {
    const text = 'impl A { fn run() { fresh(); } }'
    const saved = text.replace('fresh()', 'before()')
    await open(text, 'fn run')
    assert.deepEqual(await page.evaluate(saved => {
      const stale = contexts.at(-1)
      view.dispatch({ changes: { from: 5, to: 6, insert: 'B' } })
      const current = view.state.doc.toString()
      const fresh = contexts.at(-1)
      const other = saved.replace('impl A', 'impl B')
      return [compareRust(other, current, stale), compareRust(saved, current, fresh), compareRust(other, current, fresh)]
    }, saved), [null, null, { added: [call('fresh')], removed: [call('before')] }])
    for (const source of [text + text, text + ' fn bad(', text + ' fn stub();', text + ' '.repeat(256000),
      text.replace('fresh();', 'go();'.repeat(33)), text.replace('fresh();', 'return "' + 'x'.repeat(110) + '";'),
      text.replace('impl A', 'impl Read for &A'), text.replace('fn run', 'fn r#run() {} fn run')]) {
      await open(text, 'fn run')
      assert.equal(await compare(source), null)
      assert.ok(await open(source, 'fn run'), String(source.length) + ' ' + source.slice(0, 65))
      assert.equal(await compare(saved), null)
    }
  })
}
