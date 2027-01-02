import type { ReactNode } from 'react'

/** A question that waits in a corner. It covers nothing that matters and moves nothing. */
export function Card({ title, children, actions }: { title: string; children: ReactNode; actions: ReactNode }) {
  return <section className="offer" aria-label={title}>
    <h2>{title}</h2>
    {children}
    <div>{actions}</div>
  </section>
}
