import { Annotation, StateField, type EditorSelection, type EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'

type Location = {
  selection: EditorSelection
  scroll: ReturnType<EditorView['scrollSnapshot']>
  row?: number
}

type Locations = { back: Location[], forward: Location[] }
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

function push(stack: Location[], view: EditorView) {
  const { selection } = view.state
  const { head } = selection.main
  const coords = view.coordsAtPos(view.lineBlockAt(head).from)
  const top = view.lineBlockAt(head).top - view.scrollDOM.scrollTop
  const row = coords && top >= 0 && top < view.scrollDOM.clientHeight ? top : undefined
  const entry = { selection, scroll: view.scrollSnapshot(), row }
  const previous = stack.at(-1)?.selection.eq(selection) ? stack.slice(0, -1) : stack
  return [...previous.slice(1 - limit), entry]
}

export function recordJump(view: EditorView, target: EditorSelection) {
  const locations = view.state.field(locationHistory)
  if (view.state.selection.eq(target)) return changed.of(locations)
  return changed.of({ back: push(locations.back, view), forward: [] })
}

export function travel(view: EditorView, direction: 'back' | 'forward') {
  const locations = view.state.field(locationHistory)
  const target = locations[direction].at(-1)
  if (!target) return
  const opposite = direction === 'back' ? 'forward' : 'back'
  const next = { ...locations }
  next[direction] = locations[direction].slice(0, -1)
  next[opposite] = push(locations[opposite], view)
  return { target, annotation: changed.of(next) }
}
