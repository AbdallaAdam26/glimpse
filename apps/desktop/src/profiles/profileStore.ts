import { invoke } from '@tauri-apps/api/core'
import { readSettings, storedSettings, type Settings } from '../readerSettings'

export type Profile = { name: string; settings: Settings }
export const capacity = 12

export function profileName(input: string) {
  if (/[\p{Cc}\p{Cs}]/u.test(input)) return
  const name = input.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
  if (name && Array.from(name).length <= 40) return name
}

function readProfile(entry: unknown): Profile {
  if (entry && typeof entry === 'object' && 'name' in entry && 'settings' in entry && Object.keys(entry).length === 2) {
    const settings = readSettings(entry.settings)
    if (settings && typeof entry.name === 'string' && profileName(entry.name) === entry.name) {
      return { name: entry.name, settings }
    }
  }
  throw Error('Invalid reading profile')
}

function storedProfile({ name, settings }: Profile) {
  return { name, settings: storedSettings(settings) }
}

export async function importProfile() {
  const value = await invoke('import_reader_profile')
  return value === null ? null : readProfile(value)
}

export async function exportProfile(profile: Profile) {
  const result = await invoke('export_reader_profile', { profile: storedProfile(profile) })
  if (typeof result !== 'boolean') throw Error('Invalid export response')
  return result
}

function snapshot(value: unknown) {
  if (!value || typeof value !== 'object' || !('revision' in value) || typeof value.revision !== 'string'
    || !('profiles' in value) || !Array.isArray(value.profiles) || value.profiles.length > capacity) {
    throw Error('Invalid profile list')
  }
  const profiles: Profile[] = []
  for (const entry of value.profiles) {
    const profile = readProfile(entry)
    if (profiles.some(p => p.name === profile.name)) throw Error('Duplicate reading profile')
    profiles.push(profile)
  }
  return { revision: value.revision, profiles }
}

export async function loadProfiles() {
  return snapshot(await invoke('load_reader_profiles'))
}

export async function saveProfiles(revision: string, profiles: Profile[]) {
  return snapshot(await invoke('save_reader_profiles', {
    revision,
    profiles: profiles.map(storedProfile),
  }))
}
