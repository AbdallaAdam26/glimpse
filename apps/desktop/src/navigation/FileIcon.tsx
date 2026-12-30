const paths = {
  file: 'M11.5 2.5H5A1.5 1.5 0 0 0 3.5 4v12A1.5 1.5 0 0 0 5 17.5h10a1.5 1.5 0 0 0 1.5-1.5V7.5ZM11.5 2.5v5h5',
  book: 'M10 5Q6 2 2 4v12q4-2 8 1 4-3 8-1V4q-4-2-8 1v12',
  lock: 'M6.5 8V6a3.5 3.5 0 1 1 7 0v2M10 12v1.5M5.5 8h9a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2Z',
  down: 'M5 8l5 5 5-5',
  command: 'M3 5l5 5-5 5m7 0h7',
  close: 'M5 5l10 10M15 5 5 15',
  edit: 'M3 17l1-4L14 3a2.12 2.12 0 0 1 3 3L7 16ZM12 5l3 3',
  outline: 'M3 4.5h2m3 0h9M6 10h2m3 0h6M6 15.5h2m3 0h6',
  notes: 'M5 2.5h10a2 2 0 0 1 2 2V12l-5.5 5.5H5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2ZM11.5 17.5V13a1 1 0 0 1 1-1H17M6.5 7h7M6.5 10h3',
  history: 'M2.5 3.5v4h4M3 7.5a7.25 7.25 0 1 1 .6 6M10 6v4l3 1.75',
  folder: 'M2 6V4.5A1.5 1.5 0 0 1 3.5 3H8l2 2h6.5A1.5 1.5 0 0 1 18 6.5v8A1.5 1.5 0 0 1 16.5 16h-13A1.5 1.5 0 0 1 2 14.5ZM2 8h16',
  reading: 'M1.5 16 6 4l4.5 12M3 12h6M13 9a3.5 3.5 0 0 1 5 3v4m0-4h-3a2 2 0 1 0 0 4c1.7 0 3-1 3-2',
}

export function FileIcon({ name }: { name: keyof typeof paths }) {
  return <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
}
