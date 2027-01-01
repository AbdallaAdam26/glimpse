import assert from 'node:assert/strict'

const lines = (...rows) => rows.join('\n')

function reader(page, mount) {
  return async (source, path, selection) => {
    await mount(source, path)
    return page.evaluate(([path, selection]) => explain(path, selection), [path, selection])
  }
}
const rows = ({ steps }) => steps.map(step => [step.from, step.text])

export async function scriptStepChecks(t, page, { mount }) {
  const read = reader(page, mount)

  await t.test('Steps follow loops, error handling and exits in reading order', async () => {
    const result = await read(lines('function load(paths) {', '  for (const path of paths) {', '    try {',
      '      read(path)', '    } catch (error) {', '      report(error)', '    } finally {', '      close()',
      '    }', '  }', '  while (busy(paths)) wait()', '  return paths', '}'), 'load.js')
    assert.equal(result.title, 'load')
    assert.deepEqual(rows(result), [
      [2, 'Goes through `paths`, one `path` at a time.'],
      [3, 'Tries this, and is ready for it to fail.'],
      [4, 'Runs `read`.'],
      [5, 'If it fails, continues here.'],
      [6, 'Runs `report`.'],
      [7, 'Cleans up, whether or not it worked.'],
      [8, 'Runs `close`.'],
      [11, 'Repeats while `busy(paths)`. Runs `wait`.'],
      [12, 'Answers `paths`.'],
    ])
  })

  await t.test('Steps leave out nested functions, text and comments', async () => {
    const result = await read(lines('function load(paths) {', '  const label = "for (const x of y) {}"', '  // while (x) {}',
      '  const later = () => { for (const path of paths) hidden(path) }', '  for (let i = 0; i < 3; i++) step(i)',
      '  return later', '}'), 'load.ts')
    assert.deepEqual(rows(result), [[5, 'Repeats the steps inside. Runs `step`.'], [6, 'Answers `later`.']])
  })

  await t.test('Loops on one line quote only their own brackets', async () => {
    const result = await read(lines('function load(paths) {', '  for (const path of sort(paths)) show(path)', '  return paths', '}'), 'load.js')
    assert.equal(rows(result)[0][1], 'Goes through `sort(paths)`, one `path` at a time. Runs `show`.')
  })

  await t.test('A fallback says which values trigger it', async () => {
    const result = await read(lines('function name(user) {', '  const first = user.first ?? "You"',
      '  return user.nick || first', '}'), 'name.js')
    assert.deepEqual(rows(result), [
      [2, 'Uses a fallback if the value is missing.'],
      [3, 'Answers `user.nick || first`. Uses a fallback if the value is empty or missing.'],
    ])
  })

  await t.test('A highlight keeps only the steps inside it', async () => {
    const source = lines('function load(paths) {', '  for (const path of paths) {', '    read(path)', '  }', '  return paths', '}')
    const result = await read(source, 'load.js', { from: 2, to: 4 })
    assert.equal(result.kind, 'lines')
    assert.equal(result.summary, 'Part of `load`.')
    assert.deepEqual(rows(result).map(([line]) => line), [2, 3])
  })

  await t.test('A long function stops at fourteen steps', async () => {
    const body = Array.from({ length: 20 }, (_, i) => '  step' + i + '()')
    assert.equal((await read(lines('function long() {', ...body, '}'), 'long.js')).steps.length, 14)
  })

  await t.test('Checks read as sentences and say where they lead', async () => {
    const { steps } = await read(lines('function grade(score, name) {', '  if (!name) throw new Error("who?")',
      '  if (score >= 90 && name !== undefined) return "A"', '  return score > 50', '}'), 'grade.js')
    assert.deepEqual(steps.map(step => [step.kind, step.text, step.exit ?? null]), [
      ['check', 'Checks whether `name` is empty or false.', 'If so, stops with an error: `new Error("who?")`.'],
      ['check', 'Checks whether `score` is at least `90`, and `name` isn’t missing.', 'If so, stops and answers `"A"`.'],
      ['end', 'Answers yes if `score` is more than `50`, and no otherwise.', null],
    ])
  })

  await t.test('Every case of a switch is on the map', async () => {
    const { steps } = await read(lines('function color(kind) {', '  switch (kind) {', '    case "ok": return 1',
      '    case "bad": return 2', '    default: return 0', '  }', '}'), 'color.js')
    assert.deepEqual(steps.map(step => [step.from, step.label]), [[3, 'Case'], [4, 'Case'], [5, 'Otherwise']])
    assert.match(steps[1].text, /`kind` matches `"bad"`/)
    assert.equal(steps[1].exit, 'If so, stops and answers `2`.')
  })

  await t.test('An author’s comment is used before a generated summary', async () => {
    await mount(lines('/** Opens the door. Then closes it. */', 'function door() {', '  open()', '}'), 'door.ts')
    await page.evaluate(() => jump({ line: 3 }))
    await page.waitForFunction(() => contexts.at(-1)?.name === 'door')
    const result = await page.evaluate(() => explain('door.ts'))
    assert.equal(result.summary, 'Opens the door.')
  })
}

export async function pythonStepChecks(t, page, { mount }) {
  const read = reader(page, mount)

  await t.test('Python steps name the item, the list and the error', async () => {
    const result = await read(lines('def load(paths):', '    for path in paths:', '        try:', '            read(path)',
      '        except ValueError as error:', '            report(error)', '        finally:', '            close()',
      '    while ready:', '        wait()', '    return paths'), 'load.py')
    assert.deepEqual(rows(result), [
      [2, 'Goes through `paths`, one `path` at a time.'],
      [3, 'Tries this, and is ready for it to fail.'],
      [4, 'Runs `read`.'],
      [5, 'If it fails with `ValueError`, continues here.'],
      [6, 'Runs `report`.'],
      [7, 'Cleans up, whether or not it worked.'],
      [8, 'Runs `close`.'],
      [9, 'Repeats while `ready`.'],
      [10, 'Runs `wait`.'],
      [11, 'Answers `paths`.'],
    ])
  })

  await t.test('Unfinished error handling in Python is left out instead of guessed', async () => {
    const result = await read(lines('def load():', '    try:', '        one()', '        two()', '    else: pass'), 'load.py')
    assert.ok(!rows(result).some(([, text]) => /^(?:Tries|If|Cleans)/.test(text)))
  })
}

export async function rustStepChecks(t, page, { mount }) {
  const read = reader(page, mount)

  await t.test('Rust steps cover loops and early exits with ?', async () => {
    const result = await read(lines('fn load(paths: Paths) -> Result<(), Error> {', '    for path in paths {',
      '        read(path)?;', '    }', '    loop {', '        wait();', '    }', '}'), 'load.rs')
    assert.deepEqual(rows(result), [
      [2, 'Goes through `paths`, one `path` at a time.'],
      [3, 'Runs `read`. Stops early if this fails.'],
      [5, 'Repeats the steps inside.'],
      [6, 'Runs `wait`.'],
    ])
  })

  await t.test('Rust steps name method calls, what they set, and the result', async () => {
    const result = await read(lines('pub fn save(path: &Path, text: &str) -> Result<(), Error> {',
      '    let temp = NamedTempFile::new_in(path.parent().unwrap())?;', '    temp', '        .write_all(text.as_bytes())?;',
      '    // old.persist(path)', '    Ok(())', '}'), 'save.rs')
    assert.equal(result.summary, '`save` takes `path` and `text` and relies on `NamedTempFile::new_in` and `temp.write_all`.')
    assert.deepEqual(rows(result), [
      [2, 'Sets `temp` from `NamedTempFile::new_in`. Stops early if this fails.'],
      [3, 'Runs `temp.write_all`. Stops early if this fails.'],
      [6, 'Finishes successfully.'],
    ])
  })

  await t.test('A Rust test reads as a sentence with its checks', async () => {
    await mount(lines('#[test]', 'fn a_key_is_never_saved() {', '    let text = saved().unwrap();',
      '    assert!(!text.contains("key"), "leaked");', '    assert_eq!(', '        load(), "a  b",', '    );', '}'), 'key.rs')
    await page.evaluate(() => jump({ line: 3 }))
    await page.waitForFunction(() => contexts.at(-1)?.name === 'a_key_is_never_saved')
    const result = await page.evaluate(() => explain('key.rs'))
    assert.equal(result.summary, 'A test: a key is never saved. It makes 2 checks.')
    assert.deepEqual(rows(result).slice(-2), [
      [4, 'Expects that `text.contains("key")` isn’t true.'], [5, 'Expects that `load()` equals `"a  b"`.'],
    ])
  })
}
