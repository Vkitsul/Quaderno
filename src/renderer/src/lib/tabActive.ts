import { createContext, useContext, useRef, type MutableRefObject } from 'react'

/**
 * Open tabs stay mounted even when hidden (so a PDF stays exactly where it was
 * left). Whoever listens to the keyboard or the clipboard on the whole window
 * must however react only in the visible tab.
 */
export const TabActiveContext = createContext(true)

export function useTabActive(): boolean {
  return useContext(TabActiveContext)
}

/** Like `useTabActive`, but readable inside event handlers registered only once. */
export function useTabActiveRef(): MutableRefObject<boolean> {
  const active = useTabActive()
  const ref = useRef(active)
  ref.current = active
  return ref
}
