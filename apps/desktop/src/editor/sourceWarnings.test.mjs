import assert from 'node:assert/strict'
import test from 'node:test'
import { sourceWarnings, warningOmissions } from './sourceWarnings.ts'

const credential = line => ({ line, kind: 'credential' })
const key = line => ({ line, kind: 'private-key' })
const header = prefix => '-----BEGIN ' + prefix + 'PRIVATE KEY-----'

test('warnings contain only relative lines and kinds for explicit literal assignments', () => {
  const source = [
    'function example() {',
    '  const apiKey: string = "fixture-🌿"',
    '',
    '  settings.password = "escaped\\"fixture"',
    "  return { 'access-token': 'example', API_KEY: 'other' }",
    '}',
  ].join('\n')
  assert.deepEqual(sourceWarnings(source), [credential(2), credential(4), credential(5)])
  assert.deepEqual(sourceWarnings('password: str = "example"\r\n\r\nlet ACCESS_TOKEN: &str = "fixture";\r{"api_key":"example"}'),
    [credential(1), credential(3), credential(4)])
})

test('private key markers exclude public keys, certificates and incomplete headers', () => {
  const variants = ['', 'RSA ', 'DSA ', 'EC ', 'OPENSSH ', 'ENCRYPTED ']
  assert.deepEqual(sourceWarnings(variants.map(prefix => 'value = "' + header(prefix) + '"').join('\n')),
    variants.map((_, index) => key(index + 1)))
  assert.deepEqual(sourceWarnings([header('NOT '), header('').slice(1), header('').slice(0, -1),
    header('').replace('PRIVATE', 'PUBLIC'), header('').replace('PRIVATE KEY', 'CERTIFICATE')].join('\n')), [])
})

test('empty, indirect, interpolated and ambiguous assignments stay quiet', () => {
  const lines = [
    'password = ""', "API_KEY: '   '", 'accessToken = settings.value',
    'password = getValue("fixture")', 'api_key = process.env.API_KEY',
    'password = "$PASSWORD"', 'accessToken = `${settings.token}`',
    'password === "fixture"', 'passwordHint: "example"', 'my_api_key = "example"',
    'épassword = "fixture"', 'token = "fixture"', 'secret = "fixture"',
  ]
  assert.deepEqual(sourceWarnings(lines.join('\n')), [])
  assert.deepEqual(sourceWarnings('password = ""; apiKey = "fixture"'), [credential(1)])
})

test('long lines advance past empty matches and stop at ten warnings even with two kinds on one line', () => {
  const line = 'password="";'.repeat(9000) + 'accessToken="fixture"'
  assert.deepEqual(sourceWarnings(line), [credential(1)])
  const source = 'password="fixture"\n'.repeat(9) + 'password="' + header('') + '"\n' + line
  assert.deepEqual(sourceWarnings(source), [...Array.from({ length: 9 }, (_, i) => credential(i + 1)), key(10)])
  assert.deepEqual(sourceWarnings(''), [])
})

test('mixed literal values are flagged while standalone references stay quiet across quote styles', () => {
  for (const quote of ["'", '"', '\x60']) {
    const values = [
      'fixture-${suffix}', '${prefix}-fixture', '${a}-fixture-${b}',
      '${name}', '${settings.token}', '$NAME', '  ${settings.token}  ',
    ]
    const source = values.map(value => 'password = ' + quote + value + quote).join('\r\n')
    assert.deepEqual(sourceWarnings(source), [credential(1), credential(2), credential(3)])
  }
  assert.deepEqual(sourceWarnings('apiKey = "${name}"; accessToken = "fixture-${suffix}"'), [credential(1)])
})

test('braced references require an ASCII identifier in every segment', () => {
  const check = value => sourceWarnings('password = "' + value + '"')
  for (const value of [' ${_config2.auth.token_1} ', '$NAME', '$settings.key', '$1name', '$a..b']) {
    assert.deepEqual(check(value), [], value)
  }
  for (const path of ['', '.key', 'settings.', 'a..b', '1name', 'a.2key', 'a.b-c', 'a[key]', 'get()', ' name ', 'é']) {
    assert.deepEqual(check('${' + path + '}'), [credential(1)], path)
  }
})

test('refresh tokens and client secrets match explicit assignment names and retain boundaries', () => {
  const lines = [
    'refreshToken: string = "fixture"', "REFRESH_TOKEN = 'fixture'", '{"refresh-token":"fixture"}',
    'settings.clientSecret = `fixture`', 'CLIENT_SECRET: &str = "fixture"', "'Client-Secret': 'fixture'",
  ]
  assert.deepEqual(sourceWarnings(lines.join('\r\n')), lines.map((_, i) => credential(i + 1)))
  for (const name of ['token', 'secret', 'my_refreshToken', 'éclientSecret', 'pre-client-secret', '$refreshToken',
    'clientSecretHint', 'refresh_token_count', 'refresh__token', 'client--secret']) {
    assert.deepEqual(sourceWarnings(name + ' = "fixture"\n' + name + ' = "'), [], name)
  }
})

test('unfinished protected quotes warn even for empty or reference-shaped drafts', () => {
  assert.deepEqual(sourceWarnings('accessToken = "fixture\napiKey = "fixture\\"'), [credential(1), credential(2)])
  for (const name of ['password', 'apiKey', 'accessToken', 'refresh_token', 'client-secret',
    'Authorization', 'Proxy-Authorization', 'X-API-Key']) {
    for (const quote of ["'", '"', '`']) {
      const start = name + ' = ' + quote
      for (const value of ['', '  ', '$NAME', '${name}', '${settings.token}']) {
        assert.deepEqual(sourceWarnings(start + value), [credential(1)])
        assert.deepEqual(sourceWarnings(start + value + quote), [])
      }
      assert.deepEqual(sourceWarnings(start + 'fixture' + '\\' + quote), [credential(1)])
      assert.deepEqual(sourceWarnings(start + 'fixture' + '\\'), [credential(1)])
    }
  }
})

test('unfinished values cite the opening line across mixed endings and respect the warning cap', () => {
  const source = 'first\r\nclientSecret = `\nfixture\r`\r\n\npassword = ""; refreshToken = "fixture'
  assert.deepEqual(sourceWarnings(source), [credential(2), credential(6)])
  assert.deepEqual(sourceWarnings('CLIENT_SECRET = `\r\n'.repeat(12)),
    Array.from({ length: 10 }, (_, i) => credential(i + 1)))
})

test('exact authorization headers warn on quoted literals and prefixed references', () => {
  const source = [
    '{"Authorization": "Bearer fixture"}',
    "'pRoXy-AUTHORIZATION': 'Basic fixture'",
    'X-API-Key = "fixture"',
    'headers.authorization = `Bearer ${settings.value}`',
    '"PROXY-Authorization": "Basic $NAME"',
    "'x-api-key': 'fixture-${suffix}'",
  ]
  assert.deepEqual(sourceWarnings(source.join('\r\n')), source.map((_, i) => credential(i + 1)))
})

test('header names require literal hyphens and existing key boundaries', () => {
  for (const name of ['authorizationHint', 'éAuthorization', '$authorization', 'pre-authorization',
    'proxyAuthorization', 'proxy_authorization', 'proxy--authorization', 'proxy-authorization-type',
    'XApiKey', 'x_api_key', 'x-api_key', 'x-apikey', 'x--api-key', 'other-x-api-key', 'X-API-Key-ID']) {
    assert.deepEqual(sourceWarnings('"' + name + '": "fixture"\n' + name + ' = "'), [], name)
  }
  assert.deepEqual(sourceWarnings('Authorization: settings.value\r"Proxy-Authorization": "${settings.value}"\n"X-API-Key": "$NAME"'), [])
})

test('split assignments cite the key before warnings on the value line across mixed endings', () => {
  const source = 'first\r\n  password: string = \t\n \t\r\n  "fixture"\r' +
    "'X-API-Key':\r  '" + header('') + "'; refreshToken =\r\n\t`fixture`"
  assert.deepEqual(sourceWarnings(source), [credential(2), credential(5), key(6), credential(6)])
  for (const ending of ['\n', '\r\n', '\r']) {
    const split = 'let clientSecret: &str =\t' + ending + ' \t' + ending + '  '
    for (const quote of ["'", '"', '`']) {
      for (const value of ['', '   ', '$NAME', '${settings.token}']) {
        assert.deepEqual(sourceWarnings(split + quote + value + quote), [])
        assert.deepEqual(sourceWarnings(split + quote + value + ending + quote), [credential(1)])
      }
      assert.deepEqual(sourceWarnings(split + quote + 'fixture-' + '${name}' + quote), [credential(1)])
      assert.deepEqual(sourceWarnings(split + quote + 'fixture\\' + ending + quote), [credential(1)])
    }
  }
})

test('split assignments stop at intervening code, comments and unsupported separators', () => {
  for (const gap of ['// fixture\n', '/* fixture */ ', '# fixture\r', 'value\n', 'get(', '+ ', ';\n', '\u00a0']) {
    assert.deepEqual(sourceWarnings('authorization:\n\t' + gap + '"fixture"'), [], gap)
  }
  assert.deepEqual(sourceWarnings('password =\n\t\r\n'), [])
  assert.deepEqual(sourceWarnings('apiKey =\npassword =\n "fixture"'), [credential(2)])
  assert.deepEqual(sourceWarnings('password =\n "$NAME"; accessToken = "fixture"'), [credential(2)])
  assert.deepEqual(sourceWarnings('my_password =\n "fixture"'), [])
})

test('long whitespace runs and repeated split assignments preserve the ten warning limit', () => {
  const padding = ' \t\r\n'.repeat(12000)
  assert.deepEqual(sourceWarnings('apiKey =' + padding + '"fixture"'), [credential(1)])
  assert.deepEqual(sourceWarnings('accessToken:\r\n \n "fixture"\r'.repeat(12)),
    Array.from({ length: 10 }, (_, index) => credential(1 + index * 3)))
})

test('only ASCII spacing around complete references is exempt', () => {
  for (const quote of ["'", '"', '`']) {
    const check = value => sourceWarnings('password = ' + quote + value + quote)
    for (const value of ['', '$NAME', '${settings.token}']) {
      assert.deepEqual(check(' \t' + value + '\t '), [])
      for (const suffix of ['\uFEFF', '\u0085', '\u00A0', '\v', '\f']) {
        assert.deepEqual(check(value + suffix + ' \t'), [credential(1)])
        assert.deepEqual(check(suffix + value), [credential(1)])
      }
    }
  }
})

test('triple quotes warn on the key line and cover the value and chained assignments across gaps', () => {
  for (const delimiter of ["'''", '"""', '```']) {
    for (const value of ['fixture', '', '$NAME', '${settings.token}']) {
      assert.deepEqual(sourceWarnings('apiKey = ' + delimiter + value + delimiter), [credential(1)])
    }
    const source = ['start\r\npassword =', '  ', delimiter + 'fixture', 'fixture\\' + delimiter,
      'fixture', delimiter + '; accessToken =', '"fixture"', 'keep'].join('\r')
    assert.deepEqual(sourceWarnings(source), [credential(2), credential(7)])
    assert.deepEqual(warningOmissions(source, new Set([2])), {
      lines: [2, 7], hidden: new Set([2, 4, 5, 6, 7, 8]),
    })
    assert.deepEqual(warningOmissions(source, new Set([7])), {
      lines: [2, 7], hidden: new Set([7, 8]),
    })
    assert.equal(warningOmissions(source, new Set([5])), null)
    assert.deepEqual(sourceWarnings('passwordHint = ' + delimiter + 'fixture' + delimiter), [])
  }
})

test('unfinished triple quotes warn immediately and keep the warning cap', () => {
  const draft = 'clientSecret = """\r\nfixture\nfixture'
  for (const ending of ['', '\r', '\n', '\r\n']) {
    assert.deepEqual(sourceWarnings(draft + ending), [credential(1)])
  }
  assert.deepEqual(sourceWarnings('password = """fixture"""\n'.repeat(12)),
    Array.from({ length: 10 }, (_, i) => credential(i + 1)))
})

test('backtick extents stop at the unescaped closing line and retain unrelated selections', () => {
  const source = 'password =\r\n\t\r`fixture\\`\r\n\nfixture\\\\`\rkeep\napiKey = "fixture"'
  const lines = [1, 7]
  assert.deepEqual(warningOmissions(source, new Set([1])), { lines, hidden: new Set([1, 3, 4, 5]) })
  assert.deepEqual(warningOmissions(source, new Set([7])), { lines, hidden: new Set([7]) })
  assert.deepEqual(warningOmissions(source, new Set()), { lines, hidden: new Set() })
})

test('unfinished multiline extents include real draft lines only and bound repeated malformed openings', () => {
  for (const delimiter of ['`', '"""', "'''"]) {
    const draft = 'apiKey = ' + delimiter + 'fixture\r\nfixture\rfixture\n'
    assert.deepEqual(warningOmissions(draft, new Set([1])), { lines: [1], hidden: new Set([1, 2, 3]) })
  }
  const count = 12000
  const input = 'password = `fixture\n'.repeat(count) + 'fixture'
  const plan = warningOmissions(input, new Set([1]))
  assert.equal(plan.lines.length, 10)
  assert.equal(plan.hidden.size, count + 1)
})
