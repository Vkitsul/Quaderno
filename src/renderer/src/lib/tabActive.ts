import { createContext, useContext, useRef, type MutableRefObject } from 'react'

/**
 * Le schede aperte restano montate anche quando non si vedono (così un PDF
 * resta esattamente dove lo si era lasciato). Chi ascolta la tastiera o gli
 * appunti su tutta la finestra deve però reagire solo nella scheda visibile.
 */
export const TabActiveContext = createContext(true)

export function useTabActive(): boolean {
  return useContext(TabActiveContext)
}

/** Come `useTabActive`, ma leggibile dentro i gestori di eventi registrati una volta sola. */
export function useTabActiveRef(): MutableRefObject<boolean> {
  const active = useTabActive()
  const ref = useRef(active)
  ref.current = active
  return ref
}
