import assert from 'node:assert/strict'
import test from 'node:test'
import { build } from 'esbuild'
import { attachmentRange } from './attachmentRange.ts'
import { contextBudget } from './contextBudget.ts'

const { outputFiles } = await build({
  stdin: {
    resolveDir: import.meta.dirname,
    contents: "export { contextSource } from './contextExcerpts'; export { contextOmissions } from './contextOmissions'",
  },
  bundle: true, format: 'esm', write: false,
})
const { contextSource, contextOmissions } = await import('data:text/javascript;base64,' +
  Buffer.from(outputFiles[0].contents).toString('base64'))

test('combined preview lines include attachment separators and preserve all unselected bytes', () => {
  const primary = '🌿\r\n  password = "fixture"  \rkeep\te\u0301'
  const text = 'skip\n  API_KEY: "example"\r\n\r\n終\naccessToken = "fixture"\nafter'
  const item = { request: { relativePath: 'a.txt' }, text, range: attachmentRange(text, 2, 5) }
  const source = contextSource(primary, [item])
  const lines = [2, 5, 8]
  assert.deepEqual(contextOmissions(source, new Set()), { source, lines })
  const selected = new Set([8, 2])
  const result = contextOmissions(source, selected)
  const expected = '🌿\r\n[omitted]\rkeep\te\u0301\n\n  API_KEY: "example"\r\n\r\n終\n[omitted]'
  assert.deepEqual(result, { source: expected, lines })
  assert.equal(contextBudget(result.source, 0).bytes, Buffer.byteLength(expected))
  assert.deepEqual([...selected], [8, 2])
  assert.equal(contextSource(primary, [item]), source)
})

test('multiple warnings on one line produce a single choice and preserve final separators', () => {
  const both = 'password = "-----BEGIN PRIVATE KEY-----fixture-----END PRIVATE KEY-----"'
  for (const ending of ['', '\r', '\n', '\r\n']) {
    assert.deepEqual(contextOmissions(both + ending, new Set([1])), {
      source: '[omitted]' + ending, lines: [1],
    })
  }
  assert.deepEqual(contextOmissions('', new Set()), { source: '', lines: [] })
})

test('unknown, invalid or stale lines reject the entire omission set', () => {
  const source = 'apiKey = "fixture"\nplain\n'
  for (const invalid of [0, -1, 1.5, '1', NaN, Infinity, 2, 3, 100]) {
    assert.equal(contextOmissions(source, new Set([1, invalid])), null)
  }
  assert.equal(contextOmissions('apiKey = value\nplain\n', new Set([1])), null)
})

test('only lines reported within the detector limit can be omitted', () => {
  const source = 'password = "fixture"\n'.repeat(11)
  const lines = Array.from({ length: 10 }, (_, i) => i + 1)
  assert.deepEqual(contextOmissions(source, new Set(lines)), {
    lines, source: '[omitted]\n'.repeat(10) + 'password = "fixture"\n',
  })
  assert.equal(contextOmissions(source, new Set([1, 11])), null)
})

test('split assignments omit the key and opening line only, preserving gaps and separators', () => {
  for (const eol of ['\r', '\n', '\r\n']) {
    const source = ['start', 'password: string =', ' \t', '', '  "fixture"', 'end'].join(eol)
    const expected = ['start', '[omitted]', ' \t', '', '[omitted]', 'end'].join(eol)
    assert.deepEqual(contextOmissions(source, new Set([2])), { source: expected, lines: [2] })
    assert.equal(contextOmissions(source, new Set([5])), null)
  }
  const draft = 'apiKey =\r\n \r `fixture\nremaining draft'
  assert.equal(contextOmissions(draft, new Set([1])), null)
})

test('split attachment warnings respect combined line numbers and independent choices', () => {
  const text = 'skip\rAuthorization:\r\n\t\n "fixture"\rkeep'
  const item = { request: { relativePath: 'a.txt' }, text, range: attachmentRange(text, 2, 5) }
  const source = contextSource('🌿\npassword =\n "fixture"', [item])
  const lines = [2, 5]
  assert.deepEqual(contextOmissions(source, new Set([5])), {
    lines, source: '🌿\npassword =\n "fixture"\n\n[omitted]\r\n\t\n[omitted]\rkeep',
  })
  assert.deepEqual(contextOmissions(source, new Set([5, 2])), {
    lines, source: '🌿\n[omitted]\n[omitted]\n\n[omitted]\r\n\t\n[omitted]\rkeep',
  })
})

test('omissions follow chained assignments even after another warning on the key line or the cap', () => {
  const source = 'password = "fixture"; apiKey =\n "fixture"; clientSecret:\r\n\t\r "fixture"'
  const selected = new Set([1])
  assert.deepEqual(contextOmissions(source, selected), {
    lines: [1, 2], source: '[omitted]\n[omitted]\r\n\t\r[omitted]',
  })
  assert.deepEqual([...selected], [1])
  assert.deepEqual(contextOmissions(source, new Set([2])), {
    lines: [1, 2], source: 'password = "fixture"; apiKey =\n[omitted]\r\n\t\r[omitted]',
  })
  const chain = 'apiKey =\n' + '"fixture"; password =\n'.repeat(12) + '"fixture"\nkeep'
  assert.deepEqual(contextOmissions(chain, selected), {
    lines: Array.from({ length: 10 }, (_, i) => i + 1), source: '[omitted]\n'.repeat(14) + 'keep',
  })
  assert.equal(contextOmissions(chain, new Set([1, 11])), null)
})

test('stale, indirect and exempt values never extend omissions', () => {
  for (const value of ['""', '"$NAME"', "'${settings.token}'", 'lookup("fixture")', '// gap\n"fixture"']) {
    const split = 'password =\n  ' + value
    assert.equal(contextOmissions(split, new Set([1])), null)
    assert.deepEqual(contextOmissions('apiKey = "fixture"; ' + split, new Set([1])), {
      lines: [1], source: '[omitted]\n  ' + value,
    })
  }
})

test('omitted credentials cover multiline literals through the unescaped closing delimiter', () => {
  for (const delimiter of ['`', '"""', "'''"]) {
    const value = delimiter + 'fixture\r\npart \\' + delimiter + '\rpayload 🌙\nend' + delimiter
    const source = 'keep\npassword =\r\n \t\n  ' + value + '\nkeep'
    assert.deepEqual(contextOmissions(source, new Set([2])), {
      lines: [2], source: 'keep\n[omitted]\r\n \t\n[omitted]\r\n[omitted]\r[omitted]\n[omitted]\nkeep',
    })
  }
})

test('omitted private keys require a matching footer and cover the entire payload', () => {
  for (const kind of ['', 'OPENSSH ', 'RSA ', 'ENCRYPTED ']) {
    const begin = '-----BEGIN ' + kind + 'PRIVATE KEY-----'
    const end = '-----END ' + kind + 'PRIVATE KEY-----'
    const source = 'before\r' + begin + '\r\nfixture\n' + end + '\nafter'
    assert.deepEqual(contextOmissions(source, new Set([2])), {
      lines: [2], source: 'before\r[omitted]\r\n[omitted]\n[omitted]\nafter',
    })
    assert.equal(contextOmissions(source.replace(end, ''), new Set([2])), null)
    assert.equal(contextOmissions(source.replace(end, '-----END EC PRIVATE KEY-----'), new Set([2])), null)
  }
})

test('unfinished, nested and ambiguous spans cannot release a partial omission', () => {
  for (const value of ['`fixture\nremaining', '"""fixture\nremaining', "'''fixture\nremaining",
    '`fixture ${call(`nested`)}\nremaining`', '"fixture\\\nremaining"']) {
    assert.equal(contextOmissions('password = ' + value + '\nkeep', new Set([1])), null)
  }
  const key = '-----BEGIN PRIVATE KEY-----'
  assert.equal(contextOmissions(key + '\nfixture', new Set([1])), null)
  assert.equal(contextOmissions(key + '\n' + key + '\n-----END PRIVATE KEY-----', new Set([1])), null)
})

test('a private key may close its literal immediately after the footer without hiding later code', () => {
  for (const delimiter of ['`', '"""', "'''"]) {
    for (const eol of ['\n', '\r\n']) {
      const block = ['before', 'key = ' + delimiter + '-----BEGIN PRIVATE KEY-----', 'fixture', '-----END PRIVATE KEY-----']
      const after = 'keep("🌿")'
      const source = [...block, '  ' + delimiter + (delimiter === '`' ? ';' : ''), after].join(eol)
      assert.deepEqual(contextOmissions(source, new Set([2])), {
        lines: [2], source: ['before', ...Array(4).fill('[omitted]'), after].join(eol),
      })
      for (const tail of ['', '"', delimiter === '`' ? '"""' : '`', delimiter + delimiter,
        'keep()' + eol + delimiter, delimiter + '; keep()', '\\' + delimiter]) {
        assert.equal(contextOmissions([...block, tail, after].join(eol), new Set([2])), null)
      }
    }
  }
})
