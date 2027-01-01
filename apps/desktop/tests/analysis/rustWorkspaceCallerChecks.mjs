import assert from 'node:assert/strict'

export async function rustWorkspaceCallerChecks(t, page, target, scan) {
  const path = '/Users/example/Source Files/src/helper.rs'
  const header = 'mod helper;\r\nuse self::helper::run;\r\n'
  const start = 'fn start() { run(); }'
  const calls = text => scan(text, 'src/main.rs')
  const site = (line, column) => ({ specifier: 'self::helper', local: 'run', line, column })

  await t.test('Rust callers require a fresh, unique public sibling function', async () => {
    const text = '// 🌿\r\npub fn\r\n  run() {\r\n    work();\r\n}'
    assert.equal(await target(text, path, 4), 'run')
    const results = await page.evaluate(([text, path]) => {
      const block = contexts.at(-1)
      return [namedExport(text, path, block), namedExport(text.replace('work', 'skip'), path, block),
        namedExport(text, path + '.rs', block), namedExport(text, path, { ...block, signature: 'fn run()' }),
        namedExport(' ' + text, path, { ...block })]
    }, [text, path])
    assert.deepEqual(results, ['run', undefined, undefined, undefined, undefined])
    assert.equal(await target('pub fn run() {}', 'C:\\src\\helper.rs'), 'run')
    for (const source of ['fn run() {}', 'pub(crate) fn run() {}', 'pub async fn run() {}',
      '#[cfg(test)] pub fn run() {}', 'pub fn run() {}\nfn run() {}', 'pub fn run() { make!(); }']) {
      assert.equal(await target(source, path), undefined, source)
    }
  })

  await t.test('Rust sibling scans locate direct UTF-16 callees across mixed endings and same-line calls', async () => {
    const text = header + 'fn start() {\r\t"🌿"; run(); run();\n}\nfn next() { run() }'
    for (const file of ['main.rs', 'src/lib.rs', 'src/sub/mod.rs']) {
      assert.deepEqual(await scan(text, file), { partial: false, calls: [site(4, 8), site(4, 15), site(6, 13)] })
    }
    for (const file of ['src/helper.rs', 'src/MAIN.rs', '../main.rs', '/src/main.rs', 'main.rs.bak']) {
      assert.deepEqual((await scan(text, file)).calls, [], file)
    }
    assert.deepEqual((await calls(header + start.replace('run()', 'skip()'))).calls, [])
  })

  await t.test('Rust scans reject ambiguous modules, aliases, shadows, nested and indirect calls', async () => {
    for (const prefix of ['use self::helper::run;', '#[path="else.rs"] ' + header, 'mod helper;' + header,
      header + 'fn run() {}', header + 'use self::helper::run;', header + 'use other::*;',
      header.replace('mod helper;', 'mod helper {}'), header.replace('use', '#[cfg(test)] use'),
      header.replace('::run;', '::go as run;'), header.replace('::run;', '::inner::run;'),
      header.replace('self::', 'crate::'), header + '#[cfg(test)] ']) {
      assert.deepEqual((await calls(prefix + start)).calls, [], prefix)
    }
    const shadows = ['fn arg(run: fn()) { run(); }', 'fn local() { let r#run = f; run(); }',
      'fn pattern() { if let Some(run) = x { run(); } }', 'fn indirect() { obj.run(); (run)(); self::run(); }',
      'fn nested() { let f = || run(); }', 'fn text() { "run()"; } // run()']
    assert.deepEqual(await calls(header + shadows.join('\n') + '\n' + start),
      { partial: false, calls: [site(9, 14)] })
    for (const body of ['fn run() {} run();', 'use other::*; run();', 'make!(); run();', '#[cfg(test)] run();']) {
      assert.deepEqual((await calls(header + 'fn start() { ' + body + ' }')).calls, [], body)
    }
  })

  await t.test('Rust caller scans fail closed on malformed or oversized input and cap results', async () => {
    for (const suffix of ['\0', '\nfn broken( {}', ' '.repeat(128000)]) {
      assert.deepEqual(await calls(header + start + suffix), { partial: true, calls: [] })
    }
    const result = await calls(header + 'fn start() {\n' + 'run();\n'.repeat(129) + '}')
    assert.equal(result.partial, true)
    assert.equal(result.calls.length, 128)
    assert.deepEqual(result.calls.at(-1), site(131, 1))
  })
}
