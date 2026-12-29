import { Annotation, StateField, type EditorSelection, type EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'

type Location = {
  selection: EditorSelection
  scroll: ReturnType<EditorView['scrollSnapshot']>
  row?: number
}

type Locations = { back: Location[], forward: Location[] }
export type JumpHistoryItem = {
  direction: 'back' | 'forward'
  distance: number
  line: number
  column: number
  excerpt: string
  restore: () => boolean
}

export type LocationState = { canBack: boolean, canForward: boolean }

const limit = 64
const empty: Locations = { back: [], forward: [] }
const changed = Annotation.define<Locations>()

export const locationHistory = StateField.define<Locations>({
  create: () => empty,
  update: (previous, tr) => tr.docChanged ? empty : tr.annotation(changed) ?? previous,
})

export function availability(state: EditorState): LocationState {
  const { back, forward } = state.field(locationHistory)
  return { canBack: back.length > 0, canForward: forward.length > 0 }
}

function capture(view: EditorView): Location {
  const { selection } = view.state
  const { head } = selection.main
  const coords = view.coordsAtPos(view.lineBlockAt(head).from)
  const top = view.lineBlockAt(head).top - view.scrollDOM.scrollTop
  const row = coords && top >= 0 && top < view.scrollDOM.clientHeight ? top : undefined
  return { selection, scroll: view.scrollSnapshot(), row }
}

function push(stack: Location[], entry: Location) {
  const previous = stack.at(-1)?.selection.eq(entry.selection) ? stack.slice(0, -1) : stack
  return [...previous.slice(1 - limit), entry]
}

export function recordJump(view: EditorView, target: EditorSelection) {
  const locations = view.state.field(locationHistory)
  if (view.state.selection.eq(target)) return changed.of(locations)
  return changed.of({ back: push(locations.back, capture(view)), forward: [] })
}

export function travel(view: EditorView, direction: JumpHistoryItem['direction'], distance = 1) {
  if (!Number.isSafeInteger(distance) || distance < 1) return
  const locations = view.state.field(locationHistory)
  const stack = locations[direction]
  const target = stack.at(-distance)
  if (!target) return
  const opposite = direction === 'back' ? 'forward' : 'back'
  const next = { ...locations }
  next[direction] = stack.slice(0, -distance)
  next[opposite] = push(locations[opposite], capture(view))
  for (let i = 1; i < distance; i++) next[opposite] = push(next[opposite], stack[stack.length - i])
  return { target, annotation: changed.of(next) }
}
