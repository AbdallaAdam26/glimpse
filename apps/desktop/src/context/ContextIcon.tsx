const paths = {
  back: 'M7 3 2 8l5 5M2 8h12',
  close: 'M4 4l8 8M12 4l-8 8',
  diagram: 'M2 2h5v4H2zM9 10h5v4H9zM4.5 6v4a2 2 0 0 0 2 2H9',
  evidence: 'M2 3h2m3 0h7M2 8h2m3 0h7M2 13h2m3 0h5',
  definition: 'M3 13 13 3M5 3h8v8',
}

export function ContextIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none"
    stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}
