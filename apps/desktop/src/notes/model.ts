import type { NoteAnchor } from '../editor/noteAnchor'

export const kinds = { note: 'Note', question: 'Question', bookmark: 'Bookmark' }
export type Note = { id: string; kind: keyof typeof kinds; body: string; anchor: NoteAnchor }
export type Collection = { revision: string; notes: Note[] }
export type Draft = { original?: Note; note: Note }
export type NoteStatus = 'clean' | 'draft' | 'saving'
export const limit = 200
export const bodyLimit = 4000

export function sameNote(a: Note, b?: Note) {
  return !!b && a.id === b.id && a.kind === b.kind && a.body === b.body &&
    a.anchor.line === b.anchor.line && a.anchor.fingerprint === b.anchor.fingerprint &&
    a.anchor.symbol === b.anchor.symbol && a.anchor.excerpt === b.anchor.excerpt
}

function fits(value: unknown, max: number) {
  return typeof value === 'string' && value.length <= max * 2 && Array.from(value).length <= max
}

function validNote(note: Note) {
  const anchor = note?.anchor
  return anchor && typeof note.id === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(note.id) &&
    typeof note.kind === 'string' && Object.hasOwn(kinds, note.kind) &&
    fits(note.body, bodyLimit) && Number.isSafeInteger(anchor.line) && anchor.line > 0 &&
    fits(anchor.symbol, 128) && fits(anchor.excerpt, 240) && !/[\r\n\v\f\u0085\u2028\u2029]/.test(anchor.excerpt) &&
    typeof anchor.fingerprint === 'string' && /^[0-9a-f]{8,64}$/.test(anchor.fingerprint)
}

export function checked(value: Collection) {
  if (typeof value?.revision !== 'string' || !Array.isArray(value.notes) || value.notes.length > limit ||
      !value.notes.every(validNote) || new Set(value.notes.map(item => item.id)).size !== value.notes.length) {
    throw Error('Invalid notes data.')
  }
  return value
}
