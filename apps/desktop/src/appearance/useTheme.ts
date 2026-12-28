import { useLayoutEffect, useMemo, useSyncExternalStore } from 'react'
import { warnings } from './contrast'
import { effective, variables, type Settings } from './palette'

const media = window.matchMedia('(prefers-color-scheme: dark)')
function subscribe(update: () => void) {
  media.addEventListener('change', update)
  return () => media.removeEventListener('change', update)
}

export function useTheme(settings: Settings) {
  const dark = useSyncExternalStore(subscribe, () => media.matches)
  const theme = settings.mode === 'system' ? dark ? 'dark' : 'light' : settings.mode
  const colors = useMemo(() => effective(settings, theme), [settings, theme])
  const issues = useMemo(() => warnings(colors), [colors])
  useLayoutEffect(() => {
    const root = document.documentElement
    root.toggleAttribute('data-low-contrast', issues.length > 0)
    root.dataset.theme = theme
    root.style.colorScheme = theme
    for (const [key, color] of Object.entries(variables(colors))) {
      root.style.setProperty(key, color)
    }
  }, [colors, theme, issues])
  return { theme, colors, issues }
}
