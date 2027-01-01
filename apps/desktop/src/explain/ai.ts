import { invoke, isTauri } from '@tauri-apps/api/core'
import { useCallback, useEffect, useRef, useState } from 'react'
import { languageName } from '../code/languageName'
import type { Depth } from '../preferences'
import type { OpenDoc } from '../useDocument'
import type { Connections } from './connections'
import type { Step } from './local'
import type { Subject } from './subject'

export type Provider = 'go' | 'custom'
export type AiStatus = {
  provider: Provider
  name: string
  model: string
  baseUrl: string
  connected: boolean
  /** Whether the open folder (or the single open file) may be sent. */
  allowed: boolean
}
export type AiExplanation = {
  summary: string
  steps: Step[]
  fits: string | null
  watch: string[]
}
export type AiResult =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'done'; value: AiExplanation }
  | { state: 'error'; message: string }

export function useAi(folder: string | undefined, path: string | undefined) {
  const [status, setStatus] = useState<AiStatus>()
  const refresh = useCallback(async () => {
    if (!isTauri()) return
    try {
      setStatus(await invoke<AiStatus>('ai_status', { id: folder ?? null }))
    } catch {
      setStatus(undefined)
    }
  }, [folder])
  useEffect(() => { void refresh() }, [refresh, path])
  return { status, setStatus, refresh }
}

const cache = new Map<string, AiExplanation>()
const cacheLimit = 120
export const codeLimit = 24_000

function remember(key: string, value: AiExplanation) {
  cache.delete(key)
  cache.set(key, value)
  if (cache.size > cacheLimit) cache.delete(cache.keys().next().value!)
}

function surroundings(subject: Subject, connections: Connections | null) {
  const { block } = subject
  return {
    signature: block?.signature ?? null,
    note: block?.documentation ?? null,
    usedBy: (connections?.usedBy ?? []).slice(0, 8).map(link =>
      (link.relativePath ? link.relativePath + ':' + link.line : link.name) + (link.excerpt ? ' — ' + link.excerpt : '')),
    uses: (connections?.uses ?? []).slice(0, 12).map(link => link.name + ' (' + (link.relativePath ?? link.detail) + ')'),
  }
}

export function useAiExplanation({ doc, folder, subject, connections, depth, status, auto }: {
  doc: OpenDoc
  folder: string | undefined
  subject: Subject
  connections: Connections | null
  depth: Depth
  status: AiStatus | undefined
  auto: boolean
}) {
  const key = [status?.provider, status?.baseUrl, status?.model, doc.path, subject.kind, subject.from, depth, subject.code].join('\0')
  const [live, setLive] = useState<{ key: string; result: AiResult }>({ key: '', result: { state: 'idle' } })
  const sequence = useRef(0)
  const tried = useRef('')
  const ready = !!status?.connected && status.allowed
  const tooLong = subject.code.length > codeLimit
  const settled = !connections?.searching

  const cancel = useCallback(() => {
    sequence.current++
    setLive({ key: '', result: { state: 'idle' } })
    if (isTauri()) void invoke('ai_cancel').catch(() => {})
  }, [])

  async function run(again = false) {
    if (!ready || tooLong) return
    if (!again && cache.has(key)) return setLive({ key, result: { state: 'done', value: cache.get(key)! } })
    const request = ++sequence.current
    tried.current = key
    setLive({ key, result: { state: 'loading' } })
    let result: AiResult
    try {
      const value = await invoke<AiExplanation>('ai_explain', {
        id: folder ?? null,
        request: {
          path: doc.path, file: doc.relativePath ?? doc.path.split(/[\\/]/).pop(), language: languageName(doc.path),
          title: subject.title, kind: subject.kind, from: subject.from, to: subject.to, code: subject.code,
          deep: depth === 'deep', ...surroundings(subject, connections),
        },
      })
      remember(key, value)
      result = { state: 'done', value }
    } catch (reason) {
      result = { state: 'error', message: String(reason) }
    }
    if (request === sequence.current) setLive({ key, result })
  }

  const start = useRef(run)
  useEffect(() => { start.current = run })

  // Moving to different code makes an answer in flight useless, so stop paying for it.
  const loading = live.result.state === 'loading'
  useEffect(() => {
    if (loading && live.key !== key) cancel()
  }, [loading, live.key, key, cancel])

  useEffect(() => {
    if (!auto || !ready || !subject.chosen || !settled) return
    // Once this code has been asked about, stopping or failing is final until the reader asks again.
    const timer = setTimeout(() => { if (tried.current !== key) void start.current() }, 700)
    return () => clearTimeout(timer)
  }, [auto, ready, settled, subject.chosen, key])

  const saved = cache.get(key)
  const result: AiResult = live.key === key && live.result.state !== 'idle' ? live.result
    : saved ? { state: 'done', value: saved } : { state: 'idle' }
  return { result, run, cancel, tooLong }
}
