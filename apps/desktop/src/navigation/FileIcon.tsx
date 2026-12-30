const paths = {
  file: 'M11.5 2.5H5A1.5 1.5 0 0 0 3.5 4v12A1.5 1.5 0 0 0 5 17.5h10a1.5 1.5 0 0 0 1.5-1.5V7.5ZM11.5 2.5v5h5',
  book: 'M10 5Q6 2 2 4v12q4-2 8 1 4-3 8-1V4q-4-2-8 1v12',
  lock: 'M6.5 8V6a3.5 3.5 0 1 1 7 0v2M10 12v1.5M5.5 8h9a2 2 0 0 1 2 2v5.5a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2Z',
  down: 'M5 8l5 5 5-5',
  search: 'M14 8.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 1 1 11 0ZM12.5 12.5 17 17',
  code: 'M6 5.5 1.5 10 6 14.5M14 5.5l4.5 4.5-4.5 4.5M11.5 3 8.5 17',
  command: 'M3 5l5 5-5 5m7 0h7',
  close: 'M5 5l10 10M15 5 5 15',
  edit: 'M3 17l1-4L14 3a2.12 2.12 0 0 1 3 3L7 16ZM12 5l3 3',
  outline: 'M3 4h2m3 0h9M4 7v8.5h4M4 10h4m3 0h6m-6 5.5h6',
  notes: 'M5 2.5h10a2 2 0 0 1 2 2V12l-5.5 5.5H5a2 2 0 0 1-2-2v-11a2 2 0 0 1 2-2ZM11.5 17.5V13a1 1 0 0 1 1-1H17M6.5 7h7M6.5 10h3',
  history: 'M2.5 3.5v4h4M3 7.5a7.25 7.25 0 1 1 .6 6M10 6v4l3 1.75',
  folder: 'M2 6V4.5A1.5 1.5 0 0 1 3.5 3H8l2 2h6.5A1.5 1.5 0 0 1 18 6.5v8A1.5 1.5 0 0 1 16.5 16h-13A1.5 1.5 0 0 1 2 14.5ZM2 8h16',
  settings: 'M8 2h4l.5 2 2 1.2 2-.5 2 3.4-1.5 1.5v1.2l1.5 1.5-2 3.4-2-.5-2 1.2L12 18H8l-.5-1.6-2-1.2-2 .5-2-3.4L3 10.8V9.6L1.5 8.1l2-3.4 2 .5 2-1.2ZM13 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  reading: 'M1.5 16 6 4l4.5 12M3 12h6M13 9a3.5 3.5 0 0 1 5 3v4m0-4h-3a2 2 0 1 0 0 4c1.7 0 3-1 3-2',
}

export function FileIcon({ name }: { name: keyof typeof paths }) {
  return <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor"
    strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
}

export function FileTypeIcon({ name }: { name: string }) {
  const extension = name.match(/\.([cm]?[jt]sx?|pyi?|rs|go|css|html|json|md|sql|ya?ml|toml|txt)$/i)?.[1].toLowerCase()
  if (extension) {
    const label = extension.replace(/^[cm]([jt]s)/, '$1').slice(0, 3).toUpperCase()
    return <svg viewBox="0 0 18 18" aria-hidden="true">
      <rect x="1" y="1" width="16" height="16" rx="3" fill="currentColor" opacity=".16" />
      <text x="9" y="12" textAnchor="middle" fontSize={label.length === 3 ? 7 : 9} fontWeight="650" fill="currentColor">{label}</text>
    </svg>
  }
  return <DocumentIcon name={name} />
}

export function DocumentIcon({ name }: { name: string }) {
  const code = /\.(?:[cm]?[jt]sx?|pyi?|rs|go|css|html)$/i.test(name)
  return <FileIcon name={code ? 'code' : 'file'} />
}
