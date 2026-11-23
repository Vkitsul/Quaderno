import { app, BrowserWindow, ipcMain, screen, shell, type Rectangle } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { CHANNELS } from '@shared/ipc'
import type { AppCommand, NewWindowOptions, OpenOptions, SyncMessage, TabsState, WindowInit } from '@shared/types'

/**
 * Quaderno's windows.
 *
 * Each window has its own tabs. The main process knows which pages are open
 * in which window: a page lives in one tab at a time, so two windows never
 * write to the same page and overwrite each other.
 *
 * On close the session (windows, positions and tabs) is remembered, to find
 * it again unchanged at the next start.
 */

const IS_MAC = process.platform === 'darwin'
/** Height of the tab strip: the Windows system buttons fit inside it. */
export const TITLEBAR_HEIGHT = 40

interface SessionWindow extends TabsState {
  bounds: { x?: number; y?: number; width: number; height: number }
  maximized?: boolean
}

interface Entry {
  win: BrowserWindow
  tabs: (string | null)[]
  active: number
  /** Tabs the window starts with (the renderer asks for them as soon as it is ready). */
  initial: TabsState | null
}

interface CreateOptions {
  tabs?: TabsState | null
  bounds?: SessionWindow['bounds']
  maximized?: boolean
}

export class WindowManager {
  private entries = new Map<number, Entry>()
  private session = new Map<number, SessionWindow>()
  private releases = new Map<string, () => void>()
  private sessionTimer: ReturnType<typeof setTimeout> | null = null
  private lastFocused: number | null = null
  /** Last state of the study timer, for windows opened later. */
  private timer: Record<string, unknown> | null = null
  quitting = false

  constructor(private readonly loadPage: (win: BrowserWindow) => void) {}

  private get sessionFile(): string {
    return path.join(app.getPath('userData'), 'session.json')
  }

  // --- Creation ---------------------------------------------------------------

  create(opts: CreateOptions = {}): BrowserWindow {
    const b = opts.bounds ?? { width: 1440, height: 920 }
    const win = new BrowserWindow({
      width: b.width,
      height: b.height,
      x: b.x,
      y: b.y,
      minWidth: 760,
      minHeight: 520,
      show: false,
      title: 'Quaderno',
      backgroundColor: '#191919',
      // Integrated title bar: only the system buttons remain, above the tab
      // strip (on the right on Windows, the three "traffic lights" on the left on Mac).
      ...(IS_MAC
        ? { titleBarStyle: 'hidden' as const, trafficLightPosition: { x: 16, y: 13 } }
        : {
            icon: path.join(__dirname, '../../build/icon.ico'),
            titleBarStyle: 'hidden' as const,
            titleBarOverlay: { color: '#00000000', symbolColor: '#9b9a97', height: TITLEBAR_HEIGHT }
          }),
      webPreferences: {
        preload: path.join(__dirname, '../preload/index.js'),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        spellcheck: false,
        // The study timer must fire on time even when the window is minimized.
        backgroundThrottling: false
      }
    })
    const id = win.webContents.id
    const initial = opts.tabs ?? null
    this.entries.set(id, { win, tabs: initial?.tabs ?? [], active: initial?.active ?? 0, initial })
    this.session.set(id, {
      bounds: b,
      maximized: opts.maximized,
      tabs: initial?.tabs ?? [],
      active: initial?.active ?? 0
    })

    if (opts.maximized) win.maximize()
    win.once('ready-to-show', () => win.show())
    win.on('focus', () => (this.lastFocused = id))
    const remember = (): void => {
      const s = this.session.get(id)
      if (!s || win.isDestroyed()) return
      s.maximized = win.isMaximized()
      s.bounds = win.isMaximized() ? win.getNormalBounds() : win.getBounds()
      this.saveSessionSoon()
    }
    win.on('resize', remember)
    win.on('move', remember)
    // Shutting down or restarting Windows keeps every window in the session, like quitting the app.
    win.on('session-end', () => (this.quitting = true))

    // Before closing, the renderer gets time to write its last changes
    // (normal saving waits for half a second of pause).
    let closing = false
    win.on('close', (event) => {
      remember()
      if (closing || win.webContents.isDestroyed()) return
      event.preventDefault()
      closing = true
      const done = (): void => {
        clearTimeout(timeout)
        ipcMain.removeListener(CHANNELS.readyToClose, onReady)
        if (!win.isDestroyed()) win.destroy()
        // With ⌘Q closing the window had interrupted the quit: resume it.
        if (this.quitting) app.quit()
      }
      const onReady = (e: Electron.IpcMainEvent): void => {
        if (e.sender === win.webContents) done()
      }
      const timeout = setTimeout(done, 3000)
      ipcMain.on(CHANNELS.readyToClose, onReady)
      // Closing one window out of many keeps the timer running in the others.
      win.webContents.send(CHANNELS.beforeClose, { last: this.quitting || this.entries.size <= 1 })
    })

    win.on('closed', () => {
      this.entries.delete(id)
      if (this.lastFocused === id) this.lastFocused = null
      // A window closed while others remain leaves the session; the last one
      // (or all of them, when quitting the app) stays, to be found at the next start.
      if (!this.quitting && this.entries.size > 0) this.session.delete(id)
      this.saveSessionSoon()
      this.broadcastOwners()
    })

    // External links open in the system browser.
    win.webContents.setWindowOpenHandler(({ url }) => {
      if (/^https?:|^mailto:/i.test(url)) void shell.openExternal(url)
      return { action: 'deny' }
    })
    win.webContents.on('will-navigate', (event, url) => {
      const current = win.webContents.getURL()
      if (url !== current && !url.startsWith('app://') && !url.startsWith('http://localhost')) {
        event.preventDefault()
        if (/^https?:/i.test(url)) void shell.openExternal(url)
      }
    })
    // F12 opens the developer tools: useful if something goes wrong.
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type === 'keyDown' && input.key === 'F12') {
        win.webContents.toggleDevTools()
        event.preventDefault()
      }
    })

    this.loadPage(win)
    this.lastFocused = id
    return win
  }

  /** Reopens the windows of the last session (or a single one, the first time). */
  restore(): void {
    const saved = this.readSession()
    if (!saved.length) {
      this.create({ bounds: this.legacyBounds() })
      return
    }
    // A page lives in one tab only: if the session file says otherwise, the first one wins.
    const seen = new Set<string>()
    for (const w of saved) {
      const tabs = w.tabs.filter((t) => t === null || (typeof t === 'string' && !seen.has(t)))
      for (const t of tabs) if (t) seen.add(t)
      if (!tabs.length) tabs.push(null)
      const active = Math.min(Math.max(0, w.active | 0), tabs.length - 1)
      this.create({ tabs: { tabs, active }, bounds: visibleBounds(w.bounds), maximized: w.maximized })
    }
  }

  get count(): number {
    return this.entries.size
  }

  /** Window used for PDFs opened from Finder or File Explorer. */
  focused(): BrowserWindow | null {
    const id = this.lastFocused
    const entry = id !== null ? this.entries.get(id) : undefined
    return entry?.win ?? [...this.entries.values()][0]?.win ?? null
  }

  fromSender(sender: Electron.WebContents): BrowserWindow | null {
    return this.entries.get(sender.id)?.win ?? BrowserWindow.fromWebContents(sender)
  }

  // --- Session ----------------------------------------------------------------

  private readSession(): SessionWindow[] {
    try {
      const data = JSON.parse(fs.readFileSync(this.sessionFile, 'utf8')) as { windows?: SessionWindow[] }
      return (data.windows ?? []).filter((w) => w && w.bounds && Array.isArray(w.tabs))
    } catch {
      return []
    }
  }

  /** Window size saved by previous versions (a single window). */
  private legacyBounds(): SessionWindow['bounds'] {
    try {
      const s = JSON.parse(fs.readFileSync(path.join(app.getPath('userData'), 'window-state.json'), 'utf8'))
      return visibleBounds({ width: s.width ?? 1440, height: s.height ?? 920, x: s.x, y: s.y })
    } catch {
      return { width: 1440, height: 920 }
    }
  }

  private saveSessionSoon(): void {
    if (this.sessionTimer) clearTimeout(this.sessionTimer)
    this.sessionTimer = setTimeout(() => this.saveSessionNow(), 400)
  }

  saveSessionNow(): void {
    if (this.sessionTimer) clearTimeout(this.sessionTimer)
    this.sessionTimer = null
    try {
      fs.writeFileSync(this.sessionFile, JSON.stringify({ version: 1, windows: [...this.session.values()] }))
    } catch {
      // Not precious data: at the next start the app begins with one window.
    }
  }

  // --- Pages open in the windows ----------------------------------------------

  /** Page → window that keeps it open. */
  private owners(): Record<string, number> {
    const out: Record<string, number> = {}
    for (const [id, e] of this.entries) {
      for (const t of e.tabs) if (t) out[t] = id
    }
    return out
  }

  private broadcastOwners(): void {
    this.broadcast({ type: 'owners', owners: this.owners(), windows: [...this.entries.keys()] })
  }

  /** Command from the menu: goes to the window in front. */
  command(command: AppCommand): void {
    const win = this.focused()
    if (win && !win.isDestroyed()) win.webContents.send(CHANNELS.sync, { type: 'command', command } satisfies SyncMessage)
  }

  /** Sends a message to every window (except, if given, the one that caused it). */
  broadcast(msg: SyncMessage, except?: Electron.WebContents): void {
    for (const e of this.entries.values()) {
      if (e.win.isDestroyed() || e.win.webContents === except) continue
      e.win.webContents.send(CHANNELS.sync, msg)
    }
  }

  private ownerOf(pageId: string, except: number): Entry | null {
    for (const [id, e] of this.entries) {
      if (id !== except && e.tabs.includes(pageId)) return e
    }
    return null
  }

  private bringToFront(win: BrowserWindow): void {
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }

  registerIpc(): void {
    ipcMain.handle(CHANNELS.windowInit, (e): WindowInit => {
      const entry = this.entries.get(e.sender.id)
      // Reloading the window (development) brings back the current tabs.
      const tabs = entry ? (entry.initial ?? (entry.tabs.length ? { tabs: entry.tabs, active: entry.active } : null)) : null
      const owners = this.owners()
      // This window's pages are not "open elsewhere".
      for (const [page, win] of Object.entries(owners)) if (win === e.sender.id) delete owners[page]
      return { id: e.sender.id, tabs, owners, windows: [...this.entries.keys()], timer: this.timer }
    })

    ipcMain.on(CHANNELS.broadcast, (e, msg: SyncMessage) => {
      if (msg?.type !== 'timer') return
      this.timer = msg.state
      this.broadcast(msg, e.sender)
    })

    ipcMain.on(CHANNELS.reportTabs, (e, state: TabsState) => {
      const entry = this.entries.get(e.sender.id)
      if (!entry) return
      entry.tabs = state.tabs
      entry.active = state.active
      entry.initial = null
      const s = this.session.get(e.sender.id)
      if (s) {
        s.tabs = state.tabs
        s.active = state.active
      }
      this.saveSessionSoon()
      this.broadcastOwners()
    })

    ipcMain.handle(CHANNELS.openWindow, (e, opts: NewWindowOptions) => {
      const from = this.fromSender(e.sender)
      const size = from ? from.getNormalBounds() : { width: 1200, height: 820, x: 0, y: 0 }
      const width = Math.max(760, Math.round(size.width * 0.9))
      const height = Math.max(520, Math.round(size.height * 0.9))
      // The new window appears where the tab was dropped, or slightly offset.
      const x = opts.x !== undefined ? Math.round(opts.x - 120) : size.x + 40
      const y = opts.y !== undefined ? Math.round(opts.y - 18) : size.y + 40
      this.create({ tabs: { tabs: opts.tabs, active: opts.active }, bounds: visibleBounds({ x, y, width, height }) })
    })

    ipcMain.handle(CHANNELS.closeWindow, (e) => this.fromSender(e.sender)?.close())

    ipcMain.handle(CHANNELS.focusPage, (e, pageId: string, opts?: OpenOptions) => {
      const owner = this.ownerOf(pageId, e.sender.id)
      if (!owner) return false
      owner.win.webContents.send(CHANNELS.sync, { type: 'activate', pageId, opts } satisfies SyncMessage)
      this.bringToFront(owner.win)
      return true
    })

    ipcMain.handle(CHANNELS.takePage, async (e, pageId: string) => {
      const owner = this.ownerOf(pageId, e.sender.id)
      if (!owner) return
      const requestId = randomUUID()
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          this.releases.delete(requestId)
          resolve()
        }, 2500)
        this.releases.set(requestId, () => {
          clearTimeout(timer)
          resolve()
        })
        owner.win.webContents.send(CHANNELS.sync, { type: 'release', pageId, requestId } satisfies SyncMessage)
      })
    })

    ipcMain.on(CHANNELS.pageReleased, (_e, requestId: string) => {
      const done = this.releases.get(requestId)
      this.releases.delete(requestId)
      done?.()
    })
  }
}

/** If the screen the window was on is gone, bring it back to the main one. */
function visibleBounds(b: SessionWindow['bounds']): SessionWindow['bounds'] {
  if (b.x === undefined || b.y === undefined) return b
  const r: Rectangle = { x: b.x, y: b.y, width: b.width, height: b.height }
  const visible = screen.getAllDisplays().some((d) => {
    const a = d.workArea
    return r.x + 80 > a.x && r.y >= a.y - 20 && r.x < a.x + a.width - 80 && r.y < a.y + a.height - 60
  })
  return visible ? b : { width: b.width, height: b.height }
}
