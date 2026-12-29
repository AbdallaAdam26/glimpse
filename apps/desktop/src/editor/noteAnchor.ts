import { parseSymbols, pythonMode, rustMode } from './noteSymbols'
import { isPython, isRust } from './languages'

export type NoteAnchor = {
  line: number
  excerpt: string
  symbol: string
  fingerprint: string
}

export const maxLines = 200000
export const maxTextLength = 16 * 1024 * 1024

function prefix(value: string, limit: number) {
  if (value.length <= limit) return value
  return Array.from(value.slice(0, limit * 2)).slice(0, limit).join('')
}

function checksum(value: string) {
  let a = 2166136261
  let b = 5381
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i)
    a = Math.imul(a ^ unit, 16777619)
    b = Math.imul(b, 33) ^ unit
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0')
}

export function anchorMode(path: string) {
  if (isRust(path)) return rustMode
  if (isPython(path)) return pythonMode
  if (!/\.[cm]?[jt]sx?$/i.test(path)) return 0
  return 1 + Number(/\.[cm]?tsx?$/i.test(path)) + 2 * Number(/x$/i.test(path))
}

function excerpt(text: string) {
  return prefix(text.replace(/[\v\f\u0085\u2028\u2029]/g, ' ').trim(), 240)
}

export function lineAnchor(line: number, source: string, path: string, mode: number): NoteAnchor | null {
  const display = excerpt(source)
  if (!display) return null
  return {
    line, excerpt: display, symbol: prefix(path, 128),
    fingerprint: '1' + mode + checksum(source) + checksum(path),
  }
}

function scoped(anchor: NoteAnchor) {
  return typeof anchor?.symbol === 'string' && anchor.symbol.trim().length > 0 &&
    typeof anchor.fingerprint === 'string' && /^1[1-6][a-f0-9]{32}$/.test(anchor.fingerprint)
}

export function sameNoteScope(a: NoteAnchor, b: NoteAnchor): boolean {
  return scoped(a) && scoped(b) && a.symbol === b.symbol && a.fingerprint[1] === b.fingerprint[1] &&
    a.fingerprint.slice(-16) === b.fingerprint.slice(-16)
}

function index(rows: string[], mode: number) {
  if (rows.length > maxLines) return null
  const scopes = mode ? parseSymbols(rows, mode) : null
  if (mode && !scopes) return null
  const matches = new Map<string, number | null>()
  const paths = new Map<string, string>()
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i].trim()) continue
    const path = scopes?.lines[i + 1] ?? ''
    if (scopes?.repeated.has(path) || scopes?.blocked.has(i + 1)) continue
    let scope = paths.get(path)
    if (!scope) {
      scope = checksum(path)
      paths.set(path, scope)
    }
    const key = checksum(rows[i]) + scope
    matches.set(key, matches.has(key) ? null : i + 1)
  }
  return { matches, scopes }
}

let cache: { text: string, rows: string[], modes: Map<number, ReturnType<typeof index>> } | undefined

export function resolveAnchor(text: string, anchor: NoteAnchor): number | null {
  if (!Number.isSafeInteger(anchor?.line) || anchor.line < 1 || typeof anchor.fingerprint !== 'string' ||
      !/^1[0-6][a-f0-9]{32}$/.test(anchor.fingerprint) || text.length > maxTextLength) return null
  const mode = Number(anchor.fingerprint[1])
  if (cache?.text !== text) cache = { text, rows: text.split(/\r\n?|\n/, maxLines + 1), modes: new Map() }
  if (!cache.modes.has(mode)) cache.modes.set(mode, index(cache.rows, mode))
  const data = cache.modes.get(mode)
  const line = data?.matches.get(anchor.fingerprint.slice(2))
  if (!data || !line || !anchor.excerpt || excerpt(cache.rows[line - 1]) !== anchor.excerpt) return null
  return prefix(data.scopes?.lines[line] ?? '', 128) === anchor.symbol ? line : null
}
