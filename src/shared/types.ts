/**
 * Modello dati condiviso fra processo main (archivio su disco) e renderer.
 *
 * Il quaderno è un albero di pagine. Ogni pagina ha dei metadati leggeri,
 * tenuti tutti insieme in un indice che si carica all'avvio, e un contenuto
 * che si legge solo quando la pagina viene aperta.
 */

export type PageKind = 'note' | 'canvas' | 'pdf' | 'subject' | 'folder'

/** Bollino di avanzamento: da fare, da finire, fatto. */
export type StudyStatus = 'todo' | 'doing' | 'done'

/** Le due cartelle fisse di ogni materia. */
export type FolderRole = 'theory' | 'exams'

export interface PageMeta {
  id: string
  title: string
  /** Emoji mostrata accanto al titolo; `null` usa l'icona del tipo di pagina. */
  icon: string | null
  kind: PageKind
  parentId: string | null
  /** Ordine fra le pagine sorelle (valori frazionari, si inserisce nel mezzo). */
  order: number
  createdAt: number
  updatedAt: number
  favorite?: boolean
  /** Le pagine eliminate restano nel cestino finché non lo si svuota. */
  trashedAt?: number | null
  /** Solo per le pagine PDF: il file nell'archivio. */
  assetId?: string
  /** Pagina mostrata a tutta larghezza invece che in colonna. */
  fullWidth?: boolean

  // --- Studio ---------------------------------------------------------------
  /** Bollino di avanzamento (assente = della pagina non si tiene traccia). */
  status?: StudyStatus | null
  /** Quando è cambiato l'ultima volta il bollino. */
  statusAt?: number | null
  /** Punteggio o voto annotato (per esempio "24/30" in una simulazione d'esame). */
  score?: string
  /** Minuti di studio registrati con il timer su questa pagina. */
  timeSpent?: number
  /** Solo cartelle: TEORIA o ESAMI di una materia. */
  folderRole?: FolderRole | null
  /** Solo materie: data dell'esame (AAAA-MM-GG). */
  examDate?: string | null
  /** Solo materie: colore distintivo. */
  color?: string | null
  /** Solo materie: durata della simulazione d'esame, in minuti. */
  examMinutes?: number
  /** Solo PDF: file con la soluzione, da affiancare al testo. */
  solutionAssetId?: string | null
  solutionName?: string | null
}

// --- Schede e finestre ---------------------------------------------------------

/** Modifiche all'indice delle pagine: si inviano solo le pagine toccate. */
export interface IndexPatch {
  upsert: PageMeta[]
  remove: string[]
}

/** Schede aperte in una finestra (null = Home). */
export interface TabsState {
  tabs: (string | null)[]
  active: number
}

export interface OpenOptions {
  pdfPage?: number
  query?: string
}

export interface NewWindowOptions extends TabsState {
  /** Punto dello schermo dove far comparire la finestra (per esempio dove si è lasciata la scheda). */
  x?: number
  y?: number
}

/**
 * Messaggi che il processo principale manda alle finestre per tenerle allineate:
 * ogni modifica fatta in una finestra arriva subito anche alle altre.
 */
export type SyncMessage =
  | { type: 'index'; patch: IndexPatch }
  | { type: 'search'; patch: Record<string, string | null> }
  | { type: 'content'; id: string }
  | { type: 'settings'; settings: Record<string, unknown> }
  | { type: 'session'; session: StudySession }
  | { type: 'pdftext'; id: string; text: string | null }
  /** Quale finestra ha aperta ciascuna pagina (pagina → finestra) e quali finestre esistono. */
  | { type: 'owners'; owners: Record<string, number>; windows: number[] }
  /** "Mostra questa pagina": era già aperta in una scheda di questa finestra. */
  | { type: 'activate'; pageId: string; opts?: OpenOptions }
  /** Un'altra finestra prende la pagina: chiudi la scheda e conferma. */
  | { type: 'release'; pageId: string; requestId: string }
  /** Stato del timer di studio: è uno solo per tutte le finestre. */
  | { type: 'timer'; state: Record<string, unknown> }
  /** Comando dal menu dell'app (Mac). */
  | { type: 'command'; command: AppCommand }

export type AppCommand = 'newTab' | 'newWindow' | 'closeTab' | 'reopenTab' | 'nextTab' | 'prevTab'

/** Ciò che una finestra appena aperta deve sapere. */
export interface WindowInit {
  id: number
  /** Schede con cui partire (sessione precedente o scheda staccata), null = decide la finestra. */
  tabs: TabsState | null
  owners: Record<string, number>
  windows: number[]
  timer: Record<string, unknown> | null
}

/** Una sessione di studio registrata dal timer. */
export interface StudySession {
  id: string
  pageId: string | null
  subjectId: string | null
  mode: 'pomodoro' | 'exam' | 'stopwatch'
  start: number
  minutes: number
}

/** JSON di un documento TipTap/ProseMirror. */
export interface DocJSON {
  type: string
  attrs?: Record<string, unknown>
  content?: DocJSON[]
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  text?: string
}

// --- Lavagna -----------------------------------------------------------------

export type CanvasItemType = 'text' | 'image' | 'pdf' | 'math'

export interface CanvasItem {
  id: string
  type: CanvasItemType
  x: number
  y: number
  w: number
  h: number
  z: number
  /** Testo ricco (per `text`). */
  doc?: DocJSON
  /** Colore di sfondo della scheda di testo. */
  color?: string
  /** File nell'archivio (per `image` e `pdf`). */
  assetId?: string
  /** Formula LaTeX (per `math`). */
  latex?: string
  /** Pagina mostrata (per `pdf`). */
  page?: number
  /** Nome del file (per `pdf`). */
  name?: string
}

export interface CanvasData {
  items: CanvasItem[]
  viewport: { x: number; y: number; zoom: number }
}

// --- PDF ---------------------------------------------------------------------

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink' | 'orange'

/** Rettangolo in frazioni della pagina (0..1): resta valido a ogni zoom. */
export interface NormRect {
  x: number
  y: number
  w: number
  h: number
}

export interface Highlight {
  id: string
  page: number
  rects: NormRect[]
  color: HighlightColor
  text: string
  comment?: string
  createdAt: number
}

export interface PdfState {
  highlights: Highlight[]
  lastPage?: number
  scaleValue?: string
  /** Appunti presi accanto al PDF. */
  notes?: DocJSON
  /** Se impostata, il pannello laterale mostra questa pagina di note invece di `notes`. */
  sideNoteId?: string | null
}

// --- Contenuto ---------------------------------------------------------------

export interface PageContent {
  id: string
  doc?: DocJSON
  /**
   * Contenuto iniziale in HTML (pagina di benvenuto, importazioni Markdown):
   * l'editor lo converte in `doc` la prima volta che la pagina si apre.
   */
  html?: string
  canvas?: CanvasData
  pdf?: PdfState
}

export interface AssetMeta {
  id: string
  name: string
  mime: string
  size: number
  createdAt: number
}

export interface VaultInfo {
  /** Percorso della cartella dati (solo app desktop). */
  path: string | null
  kind: 'disk' | 'browser'
}

export interface WindowThemeColors {
  background: string
  symbol: string
}
