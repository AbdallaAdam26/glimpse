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
    'accessToken = "unterminated', 'apiKey = "escaped\\"',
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
