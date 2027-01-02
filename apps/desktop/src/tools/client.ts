import { difference, offsets, toUri, type Capabilities, type Diagnostic, type WorkspaceEdit } from './protocol'

type Message = { id?: number | string | null; method?: string; params?: any; result?: any; error?: { code: number; message: string } }
type Waiting = { resolve: (value: any) => void; reject: (reason: Error) => void; timer: ReturnType<typeof setTimeout> }

export type Seen = ReadonlyMap<string, string>

export type Hooks = {
  send: (message: string) => void
  onProblems: (uri: string, problems: Diagnostic[]) => void
  /** The program asks to change files itself, such as after a quick fix. */
  onEdit: (edit: WorkspaceEdit) => Promise<boolean>
  /** Answers may have changed without an edit, so open files should be asked about again. */
  onRefresh: () => void
}

const cancelled = -32800
const outdated = -32801

/** What Glimpse can do with a program's answers, which decides what it sends. */
const abilities = {
  workspace: {
    applyEdit: true, configuration: true, workspaceFolders: true,
    workspaceEdit: { documentChanges: true }, fileOperations: { willRename: true, didRename: true },
    didChangeWatchedFiles: { dynamicRegistration: true }, diagnostics: { refreshSupport: true },
  },
  textDocument: {
    synchronization: { didSave: true },
    completion: {
      contextSupport: true,
      completionItem: {
        snippetSupport: true, labelDetailsSupport: true, documentationFormat: ['markdown', 'plaintext'],
        resolveSupport: { properties: ['documentation', 'detail', 'additionalTextEdits'] }, insertReplaceSupport: true,
      },
      completionList: { itemDefaults: ['editRange', 'insertTextFormat', 'data'] },
    },
    hover: { contentFormat: ['markdown', 'plaintext'] },
    signatureHelp: {
      contextSupport: true,
      signatureInformation: { documentationFormat: ['markdown', 'plaintext'], parameterInformation: { labelOffsetSupport: true }, activeParameterSupport: true },
    },
    definition: {}, references: {}, rename: { prepareSupport: false }, formatting: {},
    documentSymbol: { hierarchicalDocumentSymbolSupport: true },
    codeAction: {
      codeActionLiteralSupport: { codeActionKind: { valueSet: ['', 'quickfix', 'refactor', 'refactor.extract', 'refactor.inline', 'refactor.rewrite', 'source', 'source.organizeImports', 'source.fixAll'] } },
      isPreferredSupport: true, dataSupport: true, resolveSupport: { properties: ['edit', 'command'] },
    },
    publishDiagnostics: {}, diagnostic: { dynamicRegistration: true, relatedDocumentSupport: false },
  },
  window: { workDoneProgress: true },
}

/** One connection to a program that understands a language. It only speaks, and leaves showing things to others. */
export class Client {
  capabilities: Capabilities = {}
  readonly ready: Promise<void>
  private next = 1
  private waiting = new Map<number, Waiting>()
  private open = new Map<string, { version: number; text: string }>()
  private registered = new Set<string>()
  private closed = false

  constructor(private root: string, private hooks: Hooks) {
    const uri = toUri(root)
    const name = root.split(/[\\/]/).pop() ?? root
    this.ready = this.request<{ capabilities: Capabilities }>('initialize', {
      processId: null, clientInfo: { name: 'Glimpse' }, rootUri: uri, rootPath: root, workspaceFolders: [{ uri, name }], capabilities: abilities,
    }, 60_000).then(({ capabilities }) => {
      this.capabilities = capabilities
      this.notify('initialized', {})
      this.notify('workspace/didChangeConfiguration', { settings: {} })
    })
  }

  can(name: keyof Capabilities, method?: string) {
    return !!this.capabilities[name] || !!method && this.registered.has(method)
  }

  private post(message: object) {
    if (!this.closed) this.hooks.send(JSON.stringify({ jsonrpc: '2.0', ...message }))
  }

  request<T>(method: string, params: unknown, time = 12_000, signal?: AbortSignal): Promise<T> {
    if (this.closed) return Promise.reject(new Error('The language tool stopped.'))
    const id = this.next++
    return new Promise((resolve, reject) => {
      const give = (reason: string) => {
        if (!this.waiting.has(id)) return
        this.forget(id)
        this.post({ method: '$/cancelRequest', params: { id } })
        reject(new Error(reason))
      }
      const timer = setTimeout(() => give('The language tool took too long to answer.'), time)
      this.waiting.set(id, { resolve, reject, timer })
      signal?.addEventListener('abort', () => give('Stopped.'), { once: true })
      this.post({ id, method, params })
    })
  }

  notify(method: string, params: unknown) { this.post({ method, params }) }

  private forget(id: number) {
    const entry = this.waiting.get(id)
    if (entry) clearTimeout(entry.timer)
    this.waiting.delete(id)
    return entry
  }

  receive(text: string) {
    let message: Message
    try { message = JSON.parse(text) as Message } catch { return }
    if (message.method) {
      if (message.id === undefined || message.id === null) return this.heard(message.method, message.params)
      const { id } = message
      void this.asked(message.method, message.params).then(
        result => this.post({ id, result: result ?? null }),
        () => this.post({ id, error: { code: -32601, message: 'Not supported' } }),
      )
      return
    }
    const entry = this.forget(Number(message.id))
    if (!entry) return
    if (!message.error) return entry.resolve(message.result)
    const { code, message: said } = message.error
    entry.reject(new Error(code === cancelled || code === outdated ? 'The code changed meanwhile. Try again.' : said))
  }

  private heard(method: string, params: any) {
    if (method === 'textDocument/publishDiagnostics') this.hooks.onProblems(params.uri, params.diagnostics ?? [])
  }

  private async asked(method: string, params: any): Promise<unknown> {
    if (method === 'workspace/configuration') return (params.items as unknown[]).map(() => null)
    if (method === 'workspace/workspaceFolders') return [{ uri: toUri(this.root), name: this.root.split(/[\\/]/).pop() }]
    if (method === 'workspace/applyEdit') return { applied: await this.hooks.onEdit(params.edit) }
    if (method === 'client/registerCapability') {
      for (const { method: name } of params.registrations) this.registered.add(name)
      if (this.registered.has('textDocument/diagnostic')) this.hooks.onRefresh()
      return null
    }
    if (/\/refresh$/.test(method)) { this.hooks.onRefresh(); return null }
    if (/^(?:client\/unregisterCapability|window\/workDoneProgress\/create|window\/showMessageRequest)$/.test(method)) return null
    throw new Error(method)
  }

  /** Tells the program what a file holds now. Saying the same thing twice sends nothing. */
  sync(uri: string, language: string, text: string) {
    const known = this.open.get(uri)
    if (!known) {
      this.open.set(uri, { version: 1, text })
      return this.notify('textDocument/didOpen', { textDocument: { uri, languageId: language, version: 1, text } })
    }
    if (known.text === text) return
    const { textDocumentSync: sync } = this.capabilities
    const kind = typeof sync === 'object' ? sync.change : sync
    const change = difference(known.text, text)
    const where = offsets(known.text)
    const contentChanges = kind === 2
      ? [{ range: { start: where.position(change.from), end: where.position(change.to) }, text: change.text }] : [{ text }]
    known.version++
    known.text = text
    this.notify('textDocument/didChange', { textDocument: { uri, version: known.version }, contentChanges })
  }

  text(uri: string) { return this.open.get(uri)?.text }

  /** What the program knows every open file to hold. Its answers are only right for these texts. */
  seen(): Seen { return new Map([...this.open].map(([uri, { text }]) => [uri, text])) }

  /** Whether an edit was made for the versions that are open now. */
  fits({ documentChanges }: WorkspaceEdit) {
    return !documentChanges?.some(change => 'textDocument' in change && change.textDocument.version != null
      && this.open.has(change.textDocument.uri) && this.open.get(change.textDocument.uri)!.version !== change.textDocument.version)
  }

  /** Forgets files that are no longer open. */
  keep(uris: Set<string>) {
    for (const uri of this.open.keys()) {
      if (uris.has(uri)) continue
      this.open.delete(uri)
      this.notify('textDocument/didClose', { textDocument: { uri } })
    }
  }

  saved(uri: string) {
    if (this.open.has(uri)) this.notify('textDocument/didSave', { textDocument: { uri }, text: this.open.get(uri)!.text })
  }

  close() {
    this.closed = true
    for (const id of [...this.waiting.keys()]) this.forget(id)!.reject(new Error('The language tool stopped.'))
  }
}
