import type { ReadingPosition } from '../editor/readingPosition'

export function readingVisit(path: string, position?: ReadingPosition) {
  return {
    path,
    read: () => position,
    remember({ line, column, level }: ReadingPosition) {
      position = { line, column, level }
    },
  }
}

export type ReadingVisit = ReturnType<typeof readingVisit>
