import { drawings, type GlyphName } from './drawings'

// Leave more open space in small toolbar glyphs. The large action icons use
// a longer shoulder on the folder and a gentler turn into the bubble tail.
const compact: Partial<Record<GlyphName, string>> = {
  folder: 'M1.9 5.6Q1.9 3.6 4 3.6H7L9.5 5.8H16Q18.1 5.8 18.1 8V14.4Q18.1 16.5 16 16.5H4Q1.9 16.5 1.9 14.4Z',
  chat: 'M18.3 9.5C18.3 14.6 13 18.2 6.8 16.2L2.4 17.6 3.6 14C2.4 12.9 1.7 11.1 1.7 9.5A8.3 7.5 0 0 1 18.3 9.5Z',
  file: 'M5.7 2H11L16 7V16Q16 18 14 18H6Q4 18 4 16V4Q4 2 5.7 2ZM11 2V6Q11 7 12 7H16',
}

export function Glyph({ name, size = 18, opticalSize = size }: {
  name: GlyphName; size?: number; opticalSize?: number
}) {
  const [line, face] = drawings[name]
  const weight = opticalSize <= 14 ? 1.55 : opticalSize <= 18 ? 1.44 : opticalSize <= 22 ? 1.33 : 1.22
  return <svg aria-hidden="true" width={size} height={size} data-icon={name}
    viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={weight}
    strokeLinecap="round" strokeLinejoin="round">
    {face && <path d={face} stroke="none" fill="currentColor" opacity=".2" />}
    <path d={opticalSize <= 16 ? compact[name] ?? line : line} />
  </svg>
}
