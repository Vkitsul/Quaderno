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

/** Nomi dei canali IPC: un'unica fonte per main e preload. */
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
  // Finestre e schede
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

/** Schema del protocollo con cui il renderer legge i file dell'archivio. */
export const ASSET_SCHEME = 'qasset'

export interface QuadernoApi {
  /** Sistema operativo ("win32", "darwin", "linux"): cambia scorciatoie e barra del titolo. */
  platform: string
  vaultInfo(): Promise<VaultInfo>
  /** Indice delle pagine (null al primissimo avvio). */
  loadIndex(): Promise<PageMeta[] | null>
  /** Aggiorna solo le pagine toccate: le altre finestre ricevono la stessa modifica. */
  patchIndex(patch: IndexPatch): Promise<void>
  loadContent(id: string): Promise<PageContent | null>
  saveContent(id: string, content: PageContent): Promise<void>
  deleteContent(id: string): Promise<void>
  loadSearch(): Promise<Record<string, string>>
  /** Testo per la ricerca di alcune pagine (null lo toglie). */
  patchSearch(patch: Record<string, string | null>): Promise<void>
  /** File JSON nella cartella dei dati (per ora solo "stats": le sessioni di studio). */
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
   * Chiudendo la finestra il main chiede al renderer di salvare quanto è in
   * sospeso; la finestra si chiude quando la callback termina. `last` dice se
   * si sta chiudendo l'app (o l'ultima finestra) o solo questa finestra.
   */
  onBeforeClose(handler: (info: { last: boolean }) => Promise<void>): () => void
  /**
   * Sceglie un'altra cartella per i dati. Se è vuota ci si copia il quaderno
   * attuale; se contiene già un quaderno lo si usa così com'è.
   */
  chooseVault(): Promise<{ path: string; existing: boolean } | null>
  relaunch(): Promise<void>
  savePdfText(id: string, text: string): Promise<void>
  loadPdfTexts(): Promise<Record<string, string>>
  deletePdfText(id: string): Promise<void>
  /** PDF aperti da Esplora risorse ("Apri con") prima che l'interfaccia fosse pronta. */
  takeOpenFiles(): Promise<AssetMeta[]>
  /** PDF aperti da Esplora risorse mentre l'app è già in esecuzione. */
  onOpenFiles(handler: (files: AssetMeta[]) => void): () => void

  // --- Finestre e schede -------------------------------------------------------
  /** Messaggi di allineamento dalle altre finestre. */
  onSync(handler: (msg: SyncMessage) => void): () => void
  /** Manda un messaggio alle altre finestre (per ora: lo stato del timer). */
  broadcast(msg: SyncMessage): void
  windowInit(): Promise<WindowInit>
  reportTabs(state: TabsState): void
  openWindow(opts: NewWindowOptions): Promise<void>
  closeWindow(): Promise<void>
  /** Se la pagina è aperta in un'altra finestra la porta in primo piano e risponde true. */
  focusPage(pageId: string, opts?: OpenOptions): Promise<boolean>
  /** Prende la pagina da un'altra finestra (che chiude la sua scheda dopo aver salvato). */
  takePage(pageId: string): Promise<void>
  pageReleased(requestId: string): void
}
