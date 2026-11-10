import { create } from 'zustand'
import { storage } from '@/lib/storage'

/**
 * Preferenze dell'utente, salvate fuori dal quaderno (valgono per questo
 * computer, non per la cartella dei dati).
 */

export type ThemeMode = 'system' | 'light' | 'dark'

export interface PdfView {
  /** 0 = colori originali, 1 = completamente invertiti (sfondo nero, testo bianco). */
  invert: number
  /** Luminosità del PDF: 1 = invariata. */
  brightness: number
  /** Contrasto: 1 = invariato. */
  contrast: number
  /** Tonalità calda (filtro seppia) per leggere la sera: 0..1. */
  warmth: number
  /** Quando i colori sono invertiti, ruota le tinte per far tornare le immagini a colori naturali. */
  keepHues: boolean
}

export interface Settings {
  theme: ThemeMode
  sidebarOpen: boolean
  sidebarWidth: number
  pdf: PdfView
  /** Larghezza del pannello note accanto al PDF, in pixel. */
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
  /** Preferenze cambiate in un'altra finestra. */
  receive(saved: Record<string, unknown>): void
}

/**
 * Disposizione della finestra: ognuna ha la sua (si può chiudere la barra
 * laterale in una e tenerla nell'altra). Il resto vale per tutte le finestre.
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

/** Filtro CSS applicato alle pagine del PDF. */
export function pdfFilter(v: PdfView): string {
  const parts: string[] = []
  if (v.invert > 0) {
    parts.push(`invert(${v.invert.toFixed(3)})`)
    // Ruotare le tinte di 180° dopo l'inversione riporta rosso, verde e blu
    // vicino all'originale: il testo diventa chiaro ma le figure non sembrano negativi.
    if (v.keepHues && v.invert >= 0.5) parts.push('hue-rotate(180deg)')
  }
  if (v.warmth > 0) parts.push(`sepia(${(v.warmth * 0.9).toFixed(3)})`)
  if (v.brightness !== 1) parts.push(`brightness(${v.brightness.toFixed(3)})`)
  if (v.contrast !== 1) parts.push(`contrast(${v.contrast.toFixed(3)})`)
  return parts.length ? parts.join(' ') : 'none'
}
