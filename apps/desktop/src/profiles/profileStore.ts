import { invoke } from '@tauri-apps/api/core'
import { readSettings, storedSettings, type Settings } from '../readerSettings'

export type Profile = { name: string; settings: Settings }
export const capacity = 12

export function profileName(input: string) {
  if (/[\p{Cc}\p{Cs}]/u.test(input)) return
  const name = input.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
  if (name && Array.from(name).length <= 40) return name
}

function snapshot(value: unknown) {
  if (!value || typeof value !== 'object' || !('revision' in value) || typeof value.revision !== 'string'
    || !('profiles' in value) || !Array.isArray(value.profiles) || value.profiles.length > capacity) {
    throw Error('Invalid profile list')
  }
  const profiles: Profile[] = []
  for (const entry of value.profiles) {
    const settings = readSettings(entry?.settings)
    const name = entry?.name
    if (!settings || typeof name !== 'string' || profileName(name) !== name ||
      Object.keys(entry).length !== 2 || profiles.some(profile => profile.name === name)) {
      throw Error('Invalid reading profile')
    }
    profiles.push({ name, settings })
  }
  return { revision: value.revision, profiles }
}

export async function loadProfiles() {
  return snapshot(await invoke('load_reader_profiles'))
}

export async function saveProfiles(revision: string, profiles: Profile[]) {
  return snapshot(await invoke('save_reader_profiles', {
    revision,
    profiles: profiles.map(({ name, settings }) => ({ name, settings: storedSettings(settings) })),
  }))
}
