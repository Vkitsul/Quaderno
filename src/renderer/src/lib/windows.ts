import type { NewWindowOptions, OpenOptions, SyncMessage, TabsState, WindowInit } from '@shared/types'

/**
 * Finestre e schede viste dal renderer.
 *
 * Nell'app desktop le finestre si parlano tramite il processo main; nel browser
 * (banco di prova) c'è una sola finestra e le schede si ricordano in localStorage.
 */

const api = window.quaderno

/** Si possono aprire altre finestre (solo nell'app desktop). */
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
    // Solo una comodità: al prossimo avvio si riparte dalla Home.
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

/** Se la pagina è aperta in un'altra finestra, la mostra lì e risponde true. */
export function focusPageElsewhere(pageId: string, opts?: OpenOptions): Promise<boolean> {
  return api ? api.focusPage(pageId, opts).catch(() => false) : Promise.resolve(false)
}

/** Si fa consegnare la pagina dalla finestra che la tiene aperta. */
export function takePage(pageId: string): Promise<void> {
  return api ? api.takePage(pageId).catch(() => undefined) : Promise.resolve()
}

export function pageReleased(requestId: string): void {
  api?.pageReleased(requestId)
}
