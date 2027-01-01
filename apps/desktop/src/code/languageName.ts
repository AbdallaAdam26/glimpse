const names: Array<[RegExp, string]> = [
  [/\.[cm]?tsx?$/i, 'TypeScript'], [/\.[cm]?jsx?$/i, 'JavaScript'], [/\.pyi?$/i, 'Python'], [/\.rs$/i, 'Rust'],
  [/\.jsonc?$/i, 'JSON'], [/\.css$/i, 'CSS'], [/\.html?$/i, 'HTML'], [/\.mdx?$/i, 'Markdown'],
  [/\.go$/i, 'Go'], [/\.java$/i, 'Java'], [/\.swift$/i, 'Swift'], [/\.rb$/i, 'Ruby'], [/\.(?:php|phtml)$/i, 'PHP'],
  [/\.(?:c|h)$/i, 'C'], [/\.(?:cc|cpp|cxx|hh|hpp|hxx)$/i, 'C++'], [/\.cs$/i, 'C#'], [/\.sql$/i, 'SQL'],
  [/\.(?:sh|zsh|bash)$/i, 'Shell'], [/\.ya?ml$/i, 'YAML'], [/\.toml$/i, 'TOML'],
]

export function languageName(path: string) {
  return names.find(([pattern]) => pattern.test(path))?.[1] ?? 'Plain text'
}
