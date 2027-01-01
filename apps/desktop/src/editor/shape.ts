/**
 * The part of a syntax node the drawings read. JavaScript's own nodes fit it as they are, and
 * other languages are translated into it, so one reader can explain them all.
 */
export interface Shape {
  readonly name: string
  readonly from: number
  readonly to: number
  readonly parent: Shape | null
  readonly firstChild: Shape | null
  readonly lastChild: Shape | null
  readonly nextSibling: Shape | null
  readonly type: { is(name: string): boolean }
  getChild(name: string): Shape | null
  getChildren(name: string): Shape[]
}

class Made implements Shape {
  parent: Shape | null = null
  nextSibling: Shape | null = null
  readonly type = { is: (name: string) => this.matches(name) }

  constructor(readonly name: string, readonly from: number, readonly to: number, private kids: Made[], private value: boolean) {
    kids.forEach((kid, index) => {
      kid.parent = this
      kid.nextSibling = kids[index + 1] ?? null
    })
  }

  get firstChild(): Made | null { return this.kids[0] ?? null }
  get lastChild(): Made | null { return this.kids[this.kids.length - 1] ?? null }

  private matches(name: string) {
    return this.name === name || name === 'Expression' && this.value
  }

  getChild(name: string) { return this.kids.find(kid => kid.matches(name)) ?? null }
  getChildren(name: string) { return this.kids.filter(kid => kid.matches(name)) }
}

type Span = { from: number; to: number }

/** Something with a value. */
export function valued(name: string, { from, to }: Span, kids: Made[] = []) {
  return new Made(name, from, to, kids, true)
}

/** Something that is done, or a part of it. */
export function part(name: string, { from, to }: Span, kids: Made[] = []) {
  return new Made(name, from, to, kids, false)
}

export type MadeShape = Made
