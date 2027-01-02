import { Channel, invoke } from '@tauri-apps/api/core'
import { Client, type Seen } from './client'
import { editsByFile, toPath, toUri, type Diagnostic, type TextEdit, type WorkspaceEdit } from './protocol'

type Found = { name: string; key: string; root: string; folder: string; identifier: string; program: string | null; install: string }
type Event = { kind: 'message'; text: string } | { kind: 'stopped'; reason: string }
export type OpenFile = { path: string; relativePath?: string; text: string }

/** What a file's language tool is doing. */
export type FileTools = Found & { state: 'missing' | 'starting' | 'ready' | 'stopped'; reason?: string; uri: string; client?: Client }
export type Snapshot = { files: ReadonlyMap<string, FileTools>; problems: ReadonlyMap<string, readonly Diagnostic[]> }

type Running = { client: Client; server?: number; state: FileTools['state']; reason?: string; began: number; restarted: boolean }
export type LanguageHooks = {
  /** Makes a change a program asked for. Answers whether it was made. */
  onEdit: (edits: Map<string, TextEdit[]>, seen: Seen) => Promise<boolean>
}

const empty: Snapshot = { files: new Map(), problems: new Map() }

/** Starts a language tool for each project that has an open file, and keeps them up to date. */
export class Languages {
  snapshot: Snapshot = empty
  private listeners = new Set<() => void>()
  private found = new Map<string, Found | null>()
  private asking = new Set<string>()
  private running = new Map<string, Running>()
  private docs: OpenFile[] = []
  private ended = false
  private pull: ReturnType<typeof setTimeout> | undefined
  private asked = new Map<string, string>()

  constructor(private folder: string, private hooks: LanguageHooks) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  get = () => this.snapshot

  private publish(problems = this.snapshot.problems) {
    const files = new Map<string, FileTools>()
    for (const { path } of this.docs) {
      const found = this.found.get(path)
      if (!found) continue
      const running = this.running.get(found.key)
      files.set(path, {
        ...found, uri: toUri(path), state: running?.state ?? (found.program ? 'starting' : 'missing'), reason: running?.reason, client: running?.client,
      })
    }
    this.snapshot = { files, problems }
    for (const listener of this.listeners) listener()
  }

  /** Follows the open files. Call it whenever one opens, closes or changes. */
  sync(docs: OpenFile[]) {
    if (this.ended) return
    const before = this.docs
    this.docs = docs
    for (const doc of docs) {
      const found = this.found.get(doc.path)
      if (found === undefined) void this.look(doc)
      else if (found) this.tell(doc, found)
    }
    const open = new Set(docs.map(doc => doc.path))
    if (before.some(doc => !open.has(doc.path))) {
      const uris = new Set(docs.map(doc => toUri(doc.path)))
      for (const { client, state } of this.running.values()) if (state === 'ready') client.keep(uris)
      const problems = new Map([...this.snapshot.problems].filter(([path]) => open.has(path) || !before.some(doc => doc.path === path)))
      for (const path of this.asked.keys()) if (!open.has(path)) this.asked.delete(path)
      this.publish(problems)
    }
  }

  private async look({ path, relativePath }: OpenFile) {
    if (!relativePath || this.asking.has(path)) return
    this.asking.add(path)
    try {
      this.found.set(path, await invoke<Found | null>('language_tools', { id: this.folder, relativePath }))
    } catch {
      // The file moved, or tools were turned off. Opening it again asks again.
      return
    } finally {
      this.asking.delete(path)
    }
    const found = this.found.get(path)
    const doc = this.docs.find(doc => doc.path === path)
    if (this.ended || !doc || !found) return
    if (found.program && !this.running.has(found.key)) this.start(found, relativePath)
    else this.tell(doc, found)
    this.publish()
  }

  private start(found: Found, relativePath: string, restarted = false) {
    let server: number | undefined
    let early: string[] | undefined = []
    // Messages wait until the program has a number, then go out one after another.
    let queue = Promise.resolve()
    const post = (message: string) => { queue = queue.then(() => invoke<void>('send_language', { server, message })).catch(() => {}) }
    const client = new Client(found.root, {
      send: message => early ? early.push(message) : post(message),
      onProblems: (uri, problems) => this.report(toPath(uri), problems),
      onEdit: async (edit: WorkspaceEdit) => {
        const edits = editsByFile(edit)
        return !!edits && client.fits(edit) && this.hooks.onEdit(edits, client.seen())
      },
      onRefresh: () => { this.asked.clear(); this.pullSoon() },
    })
    const running: Running = { client, state: 'starting', began: Date.now(), restarted }
    this.running.set(found.key, running)
    const events = new Channel<Event>()
    events.onmessage = event => {
      if (event.kind === 'message') return client.receive(event.text)
      client.close()
      if (this.ended || this.running.get(found.key) !== running) return
      // One that had been working gets a second chance by itself.
      if (running.state === 'ready' && !restarted && Date.now() - running.began > 20_000) {
        this.start(found, relativePath, true)
      } else {
        running.state = 'stopped'
        running.reason = event.reason.split('\n').pop()
      }
      this.publish()
    }
    invoke<number>('start_language', { id: this.folder, relativePath, events }).then(number => {
      server = running.server = number
      const waiting = early ?? []
      early = undefined
      waiting.forEach(post)
      // Glimpse may have closed the folder or started over while this one was still on its way.
      if (this.ended || this.running.get(found.key) !== running) void invoke('stop_language', { server }).catch(() => {})
    }, reason => events.onmessage({ kind: 'stopped', reason: String(reason) }))
    client.ready.then(() => {
      if (this.running.get(found.key) !== running) return
      running.state = 'ready'
      for (const doc of this.docs) if (this.found.get(doc.path)?.key === found.key) this.tell(doc, found)
      this.publish()
    }, reason => {
      if (running.state !== 'starting') return
      running.state = 'stopped'
      running.reason = (reason as Error).message
      this.publish()
    })
  }

  private tell(doc: OpenFile, found: Found) {
    const running = this.running.get(found.key)
    if (running?.state !== 'ready') return
    const uri = toUri(doc.path)
    if (running.client.text(uri) === doc.text) return
    running.client.sync(uri, found.identifier, doc.text)
    this.pullSoon()
  }

  private report(path: string, problems: Diagnostic[]) {
    if (!path || !problems.length && !this.snapshot.problems.get(path)?.length) return
    const next = new Map(this.snapshot.problems)
    if (problems.length) next.set(path, problems)
    else next.delete(path)
    this.publish(next)
  }

  /** Some programs say what is wrong by themselves. Others wait to be asked. */
  private pullSoon() {
    clearTimeout(this.pull)
    this.pull = setTimeout(() => {
      for (const { path, text } of this.docs) {
        const tools = this.snapshot.files.get(path)
        const { client } = tools ?? {}
        if (tools?.state !== 'ready' || !client?.can('diagnosticProvider', 'textDocument/diagnostic') || this.asked.get(path) === text) continue
        this.asked.set(path, text)
        const { identifier } = client.capabilities.diagnosticProvider ?? {}
        client.request<{ kind: string; items?: Diagnostic[] }>('textDocument/diagnostic', { textDocument: { uri: tools.uri }, identifier }, 30_000).then(
          ({ items }) => { if (items && client.text(tools.uri) === text) this.report(path, items) },
          () => { if (this.asked.get(path) === text) this.asked.delete(path) },
        )
      }
    }, 250)
  }

  /** Files changed outside the editor, so what programs remember about them is old. */
  changed(changes: Array<{ path: string; type: 1 | 2 | 3 }>) {
    if (!changes.length) return
    const list = changes.map(({ path, type }) => ({ uri: toUri(path), type }))
    for (const { client, state } of this.running.values()) {
      if (state === 'ready') client.notify('workspace/didChangeWatchedFiles', { changes: list })
    }
    this.asked.clear()
    this.pullSoon()
  }

  saved(path: string) {
    const tools = this.snapshot.files.get(path)
    if (tools?.state === 'ready') tools.client?.saved(tools.uri)
    this.changed([{ path, type: 2 }])
  }

  /** The changes other files need when one is renamed, such as their imports. */
  async renaming(from: string, to: string): Promise<Map<string, TextEdit[]>> {
    const all = new Map<string, TextEdit[]>()
    const files = [{ oldUri: toUri(from), newUri: toUri(to) }]
    for (const { client, state } of this.running.values()) {
      if (state !== 'ready' || !client.capabilities.workspace?.fileOperations?.willRename) continue
      const edit = await client.request<WorkspaceEdit | null>('workspace/willRenameFiles', { files }, 15_000).catch(() => null)
      for (const [path, edits] of edit && editsByFile(edit) || []) all.set(path, edits)
    }
    return all
  }

  /** Looks again for programs that weren't there, or starts one that stopped. */
  retry() {
    for (const [key, { state }] of this.running) if (state === 'stopped') this.running.delete(key)
    for (const [path, found] of this.found) if (!found || !this.running.has(found.key)) this.found.delete(path)
    this.sync(this.docs)
    this.publish()
  }

  /** Stops everything and starts again, for when a program has lost its way. */
  restart() {
    for (const { client, server } of this.running.values()) {
      client.close()
      if (server !== undefined) void invoke('stop_language', { server }).catch(() => {})
    }
    this.running.clear()
    this.asked.clear()
    this.publish(new Map())
    this.retry()
  }

  end() {
    this.ended = true
    clearTimeout(this.pull)
    for (const { client, server } of this.running.values()) {
      client.close()
      if (server !== undefined) void invoke('stop_language', { server }).catch(() => {})
    }
    this.running.clear()
  }
}
