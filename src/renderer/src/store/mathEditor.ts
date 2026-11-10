import { create } from 'zustand'

/**
 * Finestrella di modifica delle formule.
 *
 * Ne esiste una sola nell'app: formule nel testo, formule su riga a sé e
 * formule sulla lavagna la aprono passando l'elemento a cui agganciarla e le
 * funzioni da chiamare quando il sorgente cambia.
 */
export interface MathEditTarget {
  anchor: HTMLElement
  latex: string
  display: boolean
  onChange(latex: string): void
  /** Chiusura normale; `latex` è il valore finale. */
  onClose(latex: string): void
  onDelete(): void
}

interface MathEditorState {
  target: MathEditTarget | null
  open(target: MathEditTarget): void
  /** Aggiorna il sorgente mentre si scrive e lo applica subito alla formula. */
  update(latex: string): void
  /** Chiude salvando; con `deleted` la formula è già stata rimossa. */
  close(deleted?: boolean): void
}

export const useMathEditor = create<MathEditorState>((set, get) => ({
  target: null,
  open(target) {
    const cur = get().target
    if (cur && cur.anchor !== target.anchor) cur.onClose(cur.latex)
    set({ target })
  },
  update(latex) {
    const cur = get().target
    if (!cur) return
    cur.onChange(latex)
    set({ target: { ...cur, latex } })
  },
  close(deleted = false) {
    const cur = get().target
    set({ target: null })
    if (cur && !deleted) cur.onClose(cur.latex)
  }
}))
