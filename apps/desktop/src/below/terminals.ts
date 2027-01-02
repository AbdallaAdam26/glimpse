import { Channel, invoke } from '@tauri-apps/api/core'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal, type ILink } from '@xterm/xterm'
import { placesIn, type Place } from '../shell/tasks'

export type Session = { id: number; title: string; host: HTMLDivElement; term: Terminal; problem?: string }
type Running = Session & { fit: FitAddon; server?: number; over?: boolean; write: (text: string) => void }

const colors = {
  background: '#131315', foreground: '#d6d6da', cursor: '#ececee', cursorAccent: '#131315', selectionBackground: '#ffffff2b',
  black: '#2c2c31', red: '#e5807a', green: '#84cba3', yellow: '#e3bd78', blue: '#93b9f4', magenta: '#c4a5e0', cyan: '#86c8c2', white: '#d6d6da',
  brightBlack: '#84848e', brightRed: '#f09a94', brightGreen: '#9fdcb9', brightYellow: '#f0d196', brightBlue: '#b0ccf8', brightMagenta: '#d5bdec', brightCyan: '#a3dad5', brightWhite: '#ffffff',
}

/** The open terminals. They keep going while the panel is hidden. */
export class Terminals {
  sessions: readonly Running[] = []
  active?: number
  private next = 1
  private listeners = new Set<() => void>()

  constructor(private folder: string, private hooks: {
    find: (place: Place) => Promise<Place | undefined>; open: (place: Place) => void; onEmpty: () => void; onEnded: () => void
  }) {}

  version = 0
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
  get = () => this.version
  private publish() {
    this.version++
    for (const listener of this.listeners) listener()
  }

  select(id: number) {
    this.active = id
    this.publish()
  }

  current() { return this.sessions.find(({ id }) => id === this.active) }

  /** Opens a shell, and types a command into it if there is one. The same task takes the place of its last run. */
  start(title = 'Terminal', command?: string) {
    const before = command && this.sessions.find(session => session.title === title)
    if (before) this.close(before.id, true)
    const host = document.createElement('div')
    host.className = 'terminal-host'
    const style = getComputedStyle(document.documentElement)
    const term = new Terminal({
      theme: colors, fontFamily: style.getPropertyValue('--mono'), fontSize: 12, lineHeight: 1.3, cursorStyle: 'bar', cursorWidth: 2,
      scrollback: 5000, macOptionIsMeta: true, minimumContrastRatio: 4.5,
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    // Keys go out one after another, so they can't arrive in another order.
    let queue: Promise<unknown> = Promise.resolve()
    const write = (text: string) => {
      queue = queue.then(() => session.server !== undefined && !session.over && invoke('write_terminal', { terminal: session.server, text })).catch(() => {})
    }
    const session: Running = { id: this.next++, title, host, term, fit, write }
    term.open(host)
    term.onData(write)
    term.onBinary(write)
    term.onResize(({ cols: columns, rows }) => {
      if (session.server !== undefined && !session.over) void invoke('resize_terminal', { terminal: session.server, columns, rows }).catch(() => {})
    })
    term.attachCustomKeyEventHandler(event => {
      if (event.type === 'keydown' && event.metaKey && event.key === 'k') {
        term.clear()
        return false
      }
      return !event.metaKey
    })
    term.registerLinkProvider({ provideLinks: (row, answer) => void this.links(term, row).then(answer, () => answer(undefined)) })

    const output = new Channel<ArrayBuffer>()
    output.onmessage = data => {
      const bytes = new Uint8Array(data)
      term.write(bytes, () => {
        if (session.server !== undefined && !session.over) void invoke('drawn_terminal', { terminal: session.server, count: bytes.length }).catch(() => {})
      })
    }
    const done = new Channel<null>()
    done.onmessage = () => {
      session.over = true
      this.hooks.onEnded()
      this.close(session.id)
    }
    this.sessions = [...this.sessions, session]
    this.active = session.id
    this.publish()
    queue = invoke<number>('open_terminal', { id: this.folder, columns: term.cols, rows: term.rows, output, done }).then(server => {
      session.server = server
      if (!this.sessions.includes(session)) return invoke('close_terminal', { terminal: server })
      const { cols: columns, rows } = term
      void invoke('resize_terminal', { terminal: server, columns, rows }).catch(() => {})
      if (command) write(command + '\r')
    }, reason => {
      session.problem = String(reason)
      session.over = true
      this.publish()
    })
  }

  /** One line of output can be several rows on the screen. */
  private async links(term: Terminal, row: number): Promise<ILink[] | undefined> {
    const { active: buffer } = term.buffer
    let first = row - 1
    while (first > 0 && buffer.getLine(first)?.isWrapped) first--
    let text = ''
    for (let at = first; at === first || buffer.getLine(at)?.isWrapped; at++) text += buffer.getLine(at)?.translateToString(false) ?? ''
    const spot = (at: number) => ({ x: at % term.cols + 1, y: first + Math.floor(at / term.cols) + 1 })
    const found = await Promise.all(placesIn(text).slice(0, 12).map(async place => {
      const target = await this.hooks.find(place)
      return target && { range: { start: spot(place.from), end: spot(place.to - 1) }, text: text.slice(place.from, place.to), activate: () => this.hooks.open(target) }
    }))
    return found.filter(link => link !== undefined)
  }

  fit() {
    const session = this.current()
    if (session?.host.isConnected && session.host.clientWidth > 0) session.fit.fit()
  }

  close(id = this.active, quiet = false) {
    const session = this.sessions.find(session => session.id === id)
    if (!session) return
    const at = this.sessions.indexOf(session)
    this.sessions = this.sessions.filter(other => other !== session)
    if (this.active === id) this.active = (this.sessions[at] ?? this.sessions[at - 1])?.id
    if (session.server !== undefined && !session.over) void invoke('close_terminal', { terminal: session.server }).catch(() => {})
    session.over = true
    session.term.dispose()
    session.host.remove()
    this.publish()
    if (!this.sessions.length && !quiet) this.hooks.onEmpty()
  }

  end() { for (const { id } of this.sessions) this.close(id, true) }
}
