import { FileIcon } from '../navigation/FileIcon'

const paths = {
  pin: 'M5 2h6M6 2v5l-2 3h8l-2-3V2M8 10v4',
  back: 'm7 3-5 5 5 5M2 8h12',
  refresh: 'M13 6a5.5 5.5 0 1 0 .2 3.5M13 2v4H9',
  next: 'm6 4 4 4-4 4',
  folder: 'M1.5 4q0-1.5 1.5-1.5h3L8 5h5q1.5 0 1.5 1.5V12q0 1.5-1.5 1.5H3q-1.5 0-1.5-1.5ZM2 6h7',
  config: 'M6 2Q4 2 4 4v2q0 2-2 2 2 0 2 2v2q0 2 2 2M10 2q2 0 2 2v2q0 2 2 2-2 0-2 2v2q0 2-2 2',
  type: 'm8 1.5 6 3v7l-6 3-6-3v-7Zm-6 3 6 3 6-3M8 7.5v7',
  function: 'M3 13h1q2 0 3-5l.5-2q.8-4 3-4H12M4 6h6m0 4 4 4m0-4-4 4',
  value: 'M8 2 14 8 8 14 2 8Z',
}

export function BrowserIcon({ icon }: { icon: keyof typeof paths | 'search' | 'close' }) {
  if (icon === 'search' || icon === 'close') return <FileIcon name={icon} />
  return <svg aria-hidden="true" data-icon={icon} width="16" height="16" viewBox="0 0 16 16"
    stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round"
    fill={icon === 'folder' ? 'currentColor' : 'none'} fillOpacity=".18">
    <path d={paths[icon]} />
  </svg>
}

export function EntryIcon({ name }: { name: string }) {
  const icon = /\.(?:[cm]?[tj]sx?|rs|py|html|css)$/i.test(name) ? 'code'
    : /\.(?:jsonc?|toml|ya?ml)$/i.test(name) ? 'config' : 'file'
  return icon === 'config' ? <BrowserIcon icon={icon} /> : <FileIcon name={icon} />
}
