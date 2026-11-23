import type { MouseEvent as ReactMouseEvent } from 'react'
import type { OpenOptions } from '@shared/types'
import { useWorkspace } from '@/store/workspace'
import { canOpenWindows } from './windows'

/**
 * Click on a link to a page, as in the browser:
 * - click: opens here;
 * - Ctrl/⌘+click or middle click: new tab behind the active one
 *   (adding Shift switches to it right away);
 * - Shift+click: new window.
 */
export function openFromClick(e: ReactMouseEvent | MouseEvent, id: string, opts?: OpenOptions): void {
  const ws = useWorkspace.getState()
  if (e.button === 1 || e.ctrlKey || e.metaKey) ws.openInNewTab(id, { ...opts, background: !e.shiftKey })
  else if (e.shiftKey && canOpenWindows) ws.openInNewWindow(id)
  else ws.openPage(id, opts)
}

/** Handlers to put on an element that opens a page. */
export function pageLinkProps(id: string, opts?: OpenOptions) {
  return {
    onClick: (e: ReactMouseEvent) => openFromClick(e, id, opts),
    // The wheel opens in a new tab (and no autoscroll).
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
