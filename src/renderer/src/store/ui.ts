import { create } from 'zustand'

/**
 * Stato dell'interfaccia che non va salvato: finestre aperte, avvisi, ecc.
 */

export interface Toast {
  id: number
  text: string
  kind: 'info' | 'error' | 'success'
  action?: { label: string; run(): void }
}

interface UiState {
  searchOpen: boolean
  settingsOpen: boolean
  trashOpen: boolean
  importOpen: boolean
  newSubjectOpen: boolean
  lightbox: string | null
  toasts: Toast[]
  set(patch: Partial<Omit<UiState, 'set' | 'toast' | 'dismiss'>>): void
  toast(text: string, kind?: Toast['kind'], action?: Toast['action']): void
  dismiss(id: number): void
}

let nextToast = 1

export const useUi = create<UiState>((set, get) => ({
  searchOpen: false,
  settingsOpen: false,
  trashOpen: false,
  importOpen: false,
  newSubjectOpen: false,
  lightbox: null,
  toasts: [],
  set(patch) {
    set(patch)
  },
  toast(text, kind = 'info', action) {
    const id = nextToast++
    set((s) => ({ toasts: [...s.toasts, { id, text, kind, action }] }))
    setTimeout(() => get().dismiss(id), action ? 6000 : 3500)
  },
  dismiss(id) {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
  }
}))

export const toast = (text: string, kind?: Toast['kind'], action?: Toast['action']): void =>
  useUi.getState().toast(text, kind, action)
