const paths = {
  note: 'M2.5 2.5h11v8l-3 3h-8zM10 13v-3h3M5 6h6M5 8.5h3',
  question: 'M14 7.5a6 6 0 1 0-11 3.3L2 14l3.6-1A6 6 0 0 0 14 7.5ZM6.3 6a1.7 1.7 0 1 1 2.5 1.5Q8 8 8 8.8M8 11h.01',
  bookmark: 'M3.5 2h9v12L8 11l-4.5 3z',
  add: 'M8 3v10M3 8h10',
  export: 'M8 10V1.5m-3 3 3-3 3 3M5 7H2.5v7h11V7H11',
}

export function NoteIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none"
    stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}
