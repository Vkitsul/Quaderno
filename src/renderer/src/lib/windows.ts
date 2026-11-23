import type { NewWindowOptions, OpenOptions, SyncMessage, TabsState, WindowInit } from '@shared/types'

/**
 * Windows and tabs as seen by the renderer.
 *
 * In the desktop app windows talk to each other through the main process; in
 * the browser (test bench) there is a single window and tabs are remembered in localStorage.
 */

const api = window.quaderno

/** Other windows can be opened (desktop app only). */
export const canOpenWindows = Boolean(api)

const TABS_KEY = 'quaderno:tabs'

export async function windowInit(): Promise<WindowInit> {
  if (api) return api.windowInit()
  let tabs: TabsState | null = null
  try {
    const raw = localStorage.getItem(TABS_KEY)
    if (raw) tabs = JSON.parse(raw) as TabsState
  } catch {
    tabs = null
  }
  return { id: 1, tabs, owners: {}, windows: [1], timer: null }
}

export function reportTabs(state: TabsState): void {
  if (api) {
    api.reportTabs(state)
    return
  }
  try {
    localStorage.setItem(TABS_KEY, JSON.stringify(state))
  } catch {
    // Just a convenience: at the next start the app begins from Home.
  }
}

export function onSync(handler: (msg: SyncMessage) => void): () => void {
  return api?.onSync(handler) ?? (() => undefined)
}

export function broadcast(msg: SyncMessage): void {
  api?.broadcast(msg)
}

export function openWindow(opts: NewWindowOptions): Promise<void> {
  return api ? api.openWindow(opts) : Promise.resolve()
}

export function closeWindow(): Promise<void> {
  return api ? api.closeWindow() : Promise.resolve()
}

/** If the page is open in another window, shows it there and answers true. */
export function focusPageElsewhere(pageId: string, opts?: OpenOptions): Promise<boolean> {
  return api ? api.focusPage(pageId, opts).catch(() => false) : Promise.resolve(false)
}

/** Asks the window that keeps the page open to hand it over. */
export function takePage(pageId: string): Promise<void> {
  return api ? api.takePage(pageId).catch(() => undefined) : Promise.resolve()
}

export function pageReleased(requestId: string): void {
  api?.pageReleased(requestId)
}
