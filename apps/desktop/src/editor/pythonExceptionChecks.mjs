import assert from 'node:assert/strict'

export async function pythonExceptionChecks(t, page, open) {
  const steps = () => page.evaluate(() => blockWalkthrough('read.py', sourceState()[0], contexts.at(-1)))

  await t.test('Python walkthrough links folded try, handlers and finally to the original lines', async () => {
    await open(['@logged', 'def read(x):', '    try:', '        load(x)', '    # outside',
      '    except ValueError as err:', '        log(err)', '    except (OSError, EOFError): pass',
      '    else: pass', '    finally: close()'].join('\r\n'), 'read.py', 2)
    assert.ok(await page.evaluate(() => foldCount() > 0))
    assert.deepEqual(await steps(), [
      { line: 3, excerpt: 'try:', description: 'Try block with exception handling' },
      { line: 4, excerpt: 'load(x)', description: 'Call to load' },
      { line: 6, excerpt: 'except ValueError as err:', description: 'Exception handler for ValueError' },
      { line: 7, excerpt: 'log(err)', description: 'Call to log' },
      { line: 8, excerpt: 'except (OSError, EOFError): pass', description: 'Exception handler' },
      { line: 10, excerpt: 'finally: close()', description: 'Finally clause · Call to close' },
    ])
    assert.deepEqual(await page.evaluate(() => contexts.at(-1).facts.map(f => f.kind)), ['call', 'call', 'call'])
    assert.ok(await page.evaluate(() => foldCount() > 0))
  })

  await t.test('Python marks except* separately and groups inline evidence without asserting execution', async () => {
    await open('def read():\n    try: load()\n    except* ValueError: pass', 'read.py')
    assert.deepEqual(await steps(), [
      { line: 2, excerpt: 'try: load()', description: 'Try block with exception handling · Call to load' },
      { line: 3, excerpt: 'except* ValueError: pass', description: 'Exception group handler for ValueError' },
    ])
  })

  await t.test('Python distinguishes a nested try in the current scope from nested functions and text', async () => {
    await open(['def read():', '    "try: except: finally:"', '    # except Fake:',
      '    def nested():', '        try: hidden()', '        except Other: pass',
      '    class Local:', '        try: hidden()', '        finally: pass',
      '    try:', '        try: pass', '        except: pass', '    finally: pass'].join('\n'), 'read.py')
    assert.deepEqual((await steps()).map(s => [s.line, s.description]), [
      [10, 'Try block with a finally clause'], [11, 'Try block with exception handling'],
      [12, 'Bare exception handler'], [13, 'Finally clause'],
    ])
  })

  await t.test('Python suppresses incomplete or ambiguous clause structures and partial evidence', async () => {
    for (const ending of ['', '\n    else: pass', '\n    except: pass\n    except Error: pass',
      '\n    except* Error: pass\n    except Other: pass', '\n    finally: pass\n' + '    work()\n'.repeat(33)]) {
      await open('def read():\n    try:\n        one()\n        two()' + ending, 'read.py')
      assert.deepEqual(await steps(), [])
    }
  })

  await t.test('Python invalidates stale exception steps after an unsaved handler edit', async () => {
    await open('def read():\n    try: pass\n    except First: pass', 'read.py')
    assert.equal((await steps())[1].description, 'Exception handler for First')
    assert.deepEqual(await page.evaluate(() => {
      const block = contexts.at(-1)
      const from = view.state.doc.toString().indexOf('First')
      view.dispatch({ changes: { from, to: from + 5, insert: 'Other' } })
      return blockWalkthrough('read.py', sourceState()[0], block)
    }), [])
    await page.waitForFunction(() => contexts.at(-1)?.revision === 1)
    assert.deepEqual((await steps())[1],
      { line: 3, excerpt: 'except Other: pass', description: 'Exception handler for Other' })
  })
}
