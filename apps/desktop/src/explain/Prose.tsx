/** Plain text with `code` spans. Nothing else is interpreted, so a reply cannot inject markup. */
export function Prose({ text }: { text: string }) {
  return text.split(/(`[^`\n]+`)/).map((part, index) =>
    part.length > 2 && part.startsWith('`') && part.endsWith('`') ? <code key={index}>{part.slice(1, -1)}</code> : part)
}
