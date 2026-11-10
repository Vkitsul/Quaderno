/**
 * Differenze fra Windows e Mac visibili nell'interfaccia: nomi dei tasti nelle
 * scorciatoie e spazio per i pulsanti della finestra.
 */

export const isMac =
  window.quaderno?.platform === 'darwin' ||
  (!window.quaderno && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent))

export const isDesktopWin = Boolean(window.quaderno) && !isMac

/**
 * Scorciatoia scritta come su Windows ("Ctrl+K", "Ctrl Maiusc M", "Alt+←")
 * nella forma del sistema in uso: su Mac "⌘K", "⌘⇧M", "⌥←".
 */
export function kbd(text: string): string {
  if (!isMac) return text
  return text
    .replace(/Ctrl[+ ]?/g, '⌘')
    .replace(/Maiusc[+ ]?/g, '⇧')
    .replace(/Alt[+ ]?/g, '⌥')
}

/** Combinazione di tasti per indietro/avanti nella cronologia delle pagine. */
export const BACK_KEY = isMac ? '⌘[' : 'Alt+←'
export const FORWARD_KEY = isMac ? '⌘]' : 'Alt+→'
