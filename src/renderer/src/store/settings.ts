import { create } from 'zustand'
import { storage } from '@/lib/storage'

/**
 * User preferences, saved outside the notebook (they apply to this computer,
 * not to the data folder).
 */

export type ThemeMode = 'system' | 'light' | 'dark'

export interface PdfView {
  /** 0 = original colors, 1 = fully inverted (black background, white text). */
  invert: number
  /** PDF brightness: 1 = unchanged. */
  brightness: number
  /** Contrast: 1 = unchanged. */
  contrast: number
  /** Warm tone (sepia filter) for reading in the evening: 0..1. */
  warmth: number
  /** When colors are inverted, rotates the hues so images get back their natural colors. */
  keepHues: boolean
}

export interface Settings {
  theme: ThemeMode
  sidebarOpen: boolean
  sidebarWidth: number
  pdf: PdfView
  /** Width of the notes panel next to the PDF, in pixels. */
  pdfNotesWidth: number
  pdfNotesOpen: boolean
  pdfSidebarOpen: boolean
  editorFont: 'sans' | 'serif'
  editorSize: number
}

export const DEFAULT_PDF_VIEW: PdfView = {
  invert: 0,
  brightness: 1,
  contrast: 1,
  warmth: 0,
  keepHues: true
}

const DEFAULTS: Settings = {
  theme: 'system',
  sidebarOpen: true,
  sidebarWidth: 260,
  pdf: DEFAULT_PDF_VIEW,
  pdfNotesWidth: 420,
  pdfNotesOpen: true,
  pdfSidebarOpen: false,
  editorFont: 'sans',
  editorSize: 16
}

interface SettingsState extends Settings {
  loaded: boolean
  load(): Promise<void>
  set(patch: Partial<Settings>): void
  setPdf(patch: Partial<PdfView>): void
  /** Preferences changed in another window. */
  receive(saved: Record<string, unknown>): void
}

/**
 * Window layout: each window has its own (the sidebar can be closed in one
 * and kept in the other). Everything else applies to all windows.
 */
const PER_WINDOW: (keyof Settings)[] = ['sidebarOpen', 'sidebarWidth', 'pdfNotesOpen', 'pdfNotesWidth', 'pdfSidebarOpen']

let timer: ReturnType<typeof setTimeout> | null = null

function persist(): void {
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    const { loaded: _l, load: _a, set: _b, setPdf: _c, receive: _d, ...data } = useSettings.getState()
    void storage.saveSettings(data as unknown as Record<string, unknown>)
  }, 400)
}

export const useSettings = create<SettingsState>((set) => ({
  ...DEFAULTS,
  loaded: false,
  async load() {
    const saved = (await storage.loadSettings()) as Partial<Settings> | null
    set({
      ...DEFAULTS,
      ...(saved ?? {}),
      pdf: { ...DEFAULT_PDF_VIEW, ...(saved?.pdf ?? {}) },
      loaded: true
    })
  },
  set(patch) {
    set(patch)
    persist()
  },
  setPdf(patch) {
    set((s) => ({ pdf: { ...s.pdf, ...patch } }))
    persist()
  },
  receive(saved) {
    const patch = { ...(saved as Partial<Settings>) }
    for (const key of PER_WINDOW) delete patch[key]
    set((s) => ({ ...patch, pdf: { ...DEFAULT_PDF_VIEW, ...s.pdf, ...(patch.pdf ?? {}) } }))
  }
}))

/** CSS filter applied to the PDF pages. */
export function pdfFilter(v: PdfView): string {
  const parts: string[] = []
  if (v.invert > 0) {
    parts.push(`invert(${v.invert.toFixed(3)})`)
    // Rotating the hues by 180° after inverting brings red, green and blue back
    // close to the original: the text turns light but figures do not look like negatives.
    if (v.keepHues && v.invert >= 0.5) parts.push('hue-rotate(180deg)')
  }
  if (v.warmth > 0) parts.push(`sepia(${(v.warmth * 0.9).toFixed(3)})`)
  if (v.brightness !== 1) parts.push(`brightness(${v.brightness.toFixed(3)})`)
  if (v.contrast !== 1) parts.push(`contrast(${v.contrast.toFixed(3)})`)
  return parts.length ? parts.join(' ') : 'none'
}
