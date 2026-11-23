import { create } from 'zustand'

/**
 * Small formula editing window.
 *
 * There is only one in the app: inline formulas, formulas on their own line
 * and formulas on the canvas open it passing the element to attach it to and
 * the functions to call when the source changes.
 */
export interface MathEditTarget {
  anchor: HTMLElement
  latex: string
  display: boolean
  onChange(latex: string): void
  /** Normal close; `latex` is the final value. */
  onClose(latex: string): void
  onDelete(): void
}

interface MathEditorState {
  target: MathEditTarget | null
  open(target: MathEditTarget): void
  /** Updates the source while typing and applies it to the formula right away. */
  update(latex: string): void
  /** Closes saving; with `deleted` the formula has already been removed. */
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
