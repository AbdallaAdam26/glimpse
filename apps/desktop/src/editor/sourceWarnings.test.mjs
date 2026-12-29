import assert from 'node:assert/strict'
import test from 'node:test'
import { sourceWarnings } from './sourceWarnings.ts'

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
