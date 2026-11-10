import type { MouseEvent as ReactMouseEvent } from 'react'
import type { OpenOptions } from '@shared/types'
import { useWorkspace } from '@/store/workspace'
import { canOpenWindows } from './windows'

/**
 * Clic su un collegamento a una pagina, come nel browser:
 * - clic: apre qui;
 * - Ctrl/⌘+clic o clic con la rotellina: nuova scheda dietro a quella attiva
 *   (con anche Maiusc ci si va subito);
 * - Maiusc+clic: nuova finestra.
 */
export function openFromClick(e: ReactMouseEvent | MouseEvent, id: string, opts?: OpenOptions): void {
  const ws = useWorkspace.getState()
  if (e.button === 1 || e.ctrlKey || e.metaKey) ws.openInNewTab(id, { ...opts, background: !e.shiftKey })
  else if (e.shiftKey && canOpenWindows) ws.openInNewWindow(id)
  else ws.openPage(id, opts)
}

/** Gestori da mettere su un elemento che apre una pagina. */
export function pageLinkProps(id: string, opts?: OpenOptions) {
  return {
    onClick: (e: ReactMouseEvent) => openFromClick(e, id, opts),
    // La rotellina apre in una nuova scheda (e niente scorrimento automatico).
    onMouseDown: (e: ReactMouseEvent) => {
      if (e.button === 1) e.preventDefault()
    },
    onAuxClick: (e: ReactMouseEvent) => {
      if (e.button !== 1) return
      e.preventDefault()
      openFromClick(e, id, opts)
    }
  }
}
