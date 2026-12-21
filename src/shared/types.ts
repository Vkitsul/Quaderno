/**
 * Data model shared between the main process (vault on disk) and the renderer.
 *
 * The notebook is a tree of pages. Each page has light metadata, all kept
 * together in an index loaded at startup, and a content that is read only
 * when the page is opened.
 */

import type { CourseData } from './course'

export type PageKind = 'note' | 'canvas' | 'pdf' | 'subject' | 'folder' | 'course'

/** Progress status: to do, in progress, done. */
export type StudyStatus = 'todo' | 'doing' | 'done'

/** The two fixed folders of every subject. */
export type FolderRole = 'theory' | 'exams'

export interface PageMeta {
  id: string
  title: string
  /** Emoji shown next to the title; `null` uses the page kind's icon. */
  icon: string | null
  kind: PageKind
  parentId: string | null
  /** Order among sibling pages (fractional values, inserting in between). */
  order: number
  createdAt: number
  updatedAt: number
  favorite?: boolean
  /** Deleted pages stay in the trash until it is emptied. */
  trashedAt?: number | null
  /** PDF pages only: the file in the vault. */
  assetId?: string
  /** Page shown at full width instead of in a column. */
  fullWidth?: boolean

  // --- Study ------------------------------------------------------------------
  /** Progress status (missing = the page is not tracked). */
  status?: StudyStatus | null
  /** When the status last changed. */
  statusAt?: number | null
  /** Score or grade noted down (for example "24/30" in a mock exam). */
  score?: string
  /** Study minutes recorded with the timer on this page. */
  timeSpent?: number
  /** Folders only: THEORY or EXAMS of a subject. */
  folderRole?: FolderRole | null
  /** Subjects only: exam date (YYYY-MM-DD). */
  examDate?: string | null
  /** Subjects only: distinctive color. */
  color?: string | null
  /** Subjects only: length of the mock exam, in minutes. */
  examMinutes?: number
  /** Subjects only: PDF shown as the cheat sheet with F2 (else the one of the guided course). */
  cheatSheetId?: string | null
  /** PDFs only: file with the solution, shown next to the text. */
  solutionAssetId?: string | null
  solutionName?: string | null
}

// --- Tabs and windows ------------------------------------------------------------

/** Changes to the page index: only the touched pages are sent. */
export interface IndexPatch {
  upsert: PageMeta[]
  remove: string[]
}

/** Tabs open in a window (null = Home). */
export interface TabsState {
  tabs: (string | null)[]
  active: number
}

export interface OpenOptions {
  pdfPage?: number
  query?: string
  /** Guided course pages: unit whose lesson opens. */
  courseUnit?: string
  /** Guided course pages: task of the plan to start. */
  courseTask?: { kind: 'lesson' | 'review' | 'exam' | 'mistakes' | 'cards' | 'drill' | 'exercise'; target: string }
}

export interface NewWindowOptions extends TabsState {
  /** Point of the screen where the window should appear (for example where the tab was dropped). */
  x?: number
  y?: number
}

/**
 * Messages the main process sends to the windows to keep them aligned:
 * every change made in a window reaches the others right away.
 */
export type SyncMessage =
  | { type: 'index'; patch: IndexPatch }
  | { type: 'search'; patch: Record<string, string | null> }
  | { type: 'content'; id: string }
  | { type: 'settings'; settings: Record<string, unknown> }
  | { type: 'session'; session: StudySession }
  | { type: 'pdftext'; id: string; text: string | null }
  /** Which window has each page open (page → window) and which windows exist. */
  | { type: 'owners'; owners: Record<string, number>; windows: number[] }
  /** "Show this page": it was already open in a tab of this window. */
  | { type: 'activate'; pageId: string; opts?: OpenOptions }
  /** Another window takes the page: close the tab and confirm. */
  | { type: 'release'; pageId: string; requestId: string }
  /** State of the study timer: there is only one for all windows. */
  | { type: 'timer'; state: Record<string, unknown> }
  /** Command from the app menu (Mac). */
  | { type: 'command'; command: AppCommand }

export type AppCommand = 'newTab' | 'newWindow' | 'closeTab' | 'reopenTab' | 'nextTab' | 'prevTab'

/** What a newly opened window needs to know. */
export interface WindowInit {
  id: number
  /** Tabs to start with (previous session or detached tab), null = the window decides. */
  tabs: TabsState | null
  owners: Record<string, number>
  windows: number[]
  timer: Record<string, unknown> | null
}

/** A study session recorded by the timer. */
export interface StudySession {
  id: string
  pageId: string | null
  subjectId: string | null
  mode: 'pomodoro' | 'exam' | 'stopwatch'
  start: number
  minutes: number
}

/** JSON of a TipTap/ProseMirror document. */
export interface DocJSON {
  type: string
  attrs?: Record<string, unknown>
  content?: DocJSON[]
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  text?: string
}

// --- Canvas ------------------------------------------------------------------

export type CanvasItemType = 'text' | 'image' | 'pdf' | 'math'

export interface CanvasItem {
  id: string
  type: CanvasItemType
  x: number
  y: number
  w: number
  h: number
  z: number
  /** Rich text (for `text`). */
  doc?: DocJSON
  /** Background color of the text card. */
  color?: string
  /** File in the vault (for `image` and `pdf`). */
  assetId?: string
  /** LaTeX formula (for `math`). */
  latex?: string
  /** Page shown (for `pdf`). */
  page?: number
  /** File name (for `pdf`). */
  name?: string
}

export interface CanvasData {
  items: CanvasItem[]
  viewport: { x: number; y: number; zoom: number }
}

// --- PDF ---------------------------------------------------------------------

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink' | 'orange'

/** Rectangle in fractions of the page (0..1): stays valid at any zoom. */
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
  /** Notes taken next to the PDF. */
  notes?: DocJSON
  /** If set, the side panel shows this note page instead of `notes`. */
  sideNoteId?: string | null
}

// --- Content -----------------------------------------------------------------

export interface PageContent {
  id: string
  doc?: DocJSON
  /**
   * Initial content in HTML (welcome page, Markdown imports): the editor
   * converts it to `doc` the first time the page opens.
   */
  html?: string
  canvas?: CanvasData
  pdf?: PdfState
  /** Guided course pages: the pack and the progress. */
  course?: CourseData
}

export interface AssetMeta {
  id: string
  name: string
  mime: string
  size: number
  createdAt: number
}

export interface VaultInfo {
  /** Path of the data folder (desktop app only). */
  path: string | null
  kind: 'disk' | 'browser'
}

export interface WindowThemeColors {
  background: string
  symbol: string
}
