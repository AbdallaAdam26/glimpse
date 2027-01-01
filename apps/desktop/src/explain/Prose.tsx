import type { Tone } from './picture'

/**
 * Plain text with `code` spans. Nothing else is interpreted, so a reply cannot inject markup.
 * A name that has a color in the picture keeps it here.
 */
export function Prose({ text, tones }: { text: string; tones?: Record<string, Tone> }) {
  return text.split(/(`[^`\n]+`)/).map((part, index) => {
    if (part.length < 3 || !part.startsWith('`') || !part.endsWith('`')) return part
    const name = part.slice(1, -1)
    return <code key={index} data-tone={tones && Object.hasOwn(tones, name) ? tones[name] : undefined}>{name}</code>
  })
}
