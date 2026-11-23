import type {
  AssetMeta,
  IndexPatch,
  NewWindowOptions,
  OpenOptions,
  PageContent,
  PageMeta,
  StudySession,
  SyncMessage,
  TabsState,
  VaultInfo,
  WindowInit,
  WindowThemeColors
} from './types'

/** IPC channel names: a single source for main and preload. */
export const CHANNELS = {
  vaultInfo: 'vault:info',
  loadIndex: 'vault:load-index',
  patchIndex: 'vault:patch-index',
  loadContent: 'vault:load-content',
  saveContent: 'vault:save-content',
  deleteContent: 'vault:delete-content',
  loadSearch: 'vault:load-search',
  patchSearch: 'vault:patch-search',
  loadData: 'vault:load-data',
  appendSession: 'vault:append-session',
  putAsset: 'vault:put-asset',
  assetMeta: 'vault:asset-meta',
  deleteAsset: 'vault:delete-asset',
  revealAsset: 'vault:reveal-asset',
  openVaultFolder: 'vault:open-folder',
  loadSettings: 'settings:load',
  saveSettings: 'settings:save',
  setTitleBar: 'window:set-title-bar',
  openExternal: 'shell:open-external',
  beforeClose: 'app:before-close',
  readyToClose: 'app:ready-to-close',
  chooseVault: 'vault:choose-folder',
  relaunch: 'app:relaunch',
  savePdfText: 'vault:save-pdf-text',
  loadPdfTexts: 'vault:load-pdf-texts',
  deletePdfText: 'vault:delete-pdf-text',
  takeOpenFiles: 'app:take-open-files',
  openFiles: 'app:open-files',
  // Windows and tabs
  sync: 'sync:message',
  broadcast: 'sync:broadcast',
  windowInit: 'win:init',
  reportTabs: 'win:report-tabs',
  openWindow: 'win:open',
  closeWindow: 'win:close',
  focusPage: 'win:focus-page',
  takePage: 'win:take-page',
  pageReleased: 'win:page-released'
} as const

/** Scheme of the protocol the renderer uses to read the vault's files. */
export const ASSET_SCHEME = 'qasset'

export interface QuadernoApi {
  /** Operating system ("win32", "darwin", "linux"): changes shortcuts and title bar. */
  platform: string
  vaultInfo(): Promise<VaultInfo>
  /** Page index (null at the very first start). */
  loadIndex(): Promise<PageMeta[] | null>
  /** Updates only the touched pages: the other windows receive the same change. */
  patchIndex(patch: IndexPatch): Promise<void>
  loadContent(id: string): Promise<PageContent | null>
  saveContent(id: string, content: PageContent): Promise<void>
  deleteContent(id: string): Promise<void>
  loadSearch(): Promise<Record<string, string>>
  /** Search text of some pages (null removes it). */
  patchSearch(patch: Record<string, string | null>): Promise<void>
  /** JSON file in the data folder (for now only "stats": the study sessions). */
  loadData(name: 'stats'): Promise<unknown>
  appendSession(session: StudySession): Promise<void>
  putAsset(data: Uint8Array, name: string, mime: string): Promise<AssetMeta>
  assetMeta(id: string): Promise<AssetMeta | null>
  deleteAsset(id: string): Promise<void>
  revealAsset(id: string): Promise<void>
  openVaultFolder(): Promise<void>
  loadSettings(): Promise<Record<string, unknown> | null>
  saveSettings(settings: Record<string, unknown>): Promise<void>
  setTitleBar(colors: WindowThemeColors): Promise<void>
  openExternal(url: string): Promise<void>
  /**
   * When a window closes, main asks the renderer to save what is pending; the
   * window closes when the callback ends. `last` tells whether the app (or the
   * last window) is closing, or just this window.
   */
  onBeforeClose(handler: (info: { last: boolean }) => Promise<void>): () => void
  /**
   * Chooses another folder for the data. If it is empty the current notebook
   * is copied there; if it already contains a notebook it is used as it is.
   */
  chooseVault(): Promise<{ path: string; existing: boolean } | null>
  relaunch(): Promise<void>
  savePdfText(id: string, text: string): Promise<void>
  loadPdfTexts(): Promise<Record<string, string>>
  deletePdfText(id: string): Promise<void>
  /** PDFs opened from File Explorer ("Open with") before the interface was ready. */
  takeOpenFiles(): Promise<AssetMeta[]>
  /** PDFs opened from File Explorer while the app is already running. */
  onOpenFiles(handler: (files: AssetMeta[]) => void): () => void

  // --- Windows and tabs -----------------------------------------------------------
  /** Sync messages from the other windows. */
  onSync(handler: (msg: SyncMessage) => void): () => void
  /** Sends a message to the other windows (for now: the timer state). */
  broadcast(msg: SyncMessage): void
  windowInit(): Promise<WindowInit>
  reportTabs(state: TabsState): void
  openWindow(opts: NewWindowOptions): Promise<void>
  closeWindow(): Promise<void>
  /** If the page is open in another window, brings it to the front and answers true. */
  focusPage(pageId: string, opts?: OpenOptions): Promise<boolean>
  /** Takes the page from another window (which closes its tab after saving). */
  takePage(pageId: string): Promise<void>
  pageReleased(requestId: string): void
}
