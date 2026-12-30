import { isTauri } from '@tauri-apps/api/core'

export const macWindow = isTauri() && navigator.platform.startsWith('Mac')
export const dragRegion = macWindow ? 'deep' : undefined
