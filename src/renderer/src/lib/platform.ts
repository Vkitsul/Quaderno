/**
 * Differences between Windows and Mac visible in the interface: key names in
 * shortcuts and room for the window buttons.
 */

export const isMac =
  window.quaderno?.platform === 'darwin' ||
  (!window.quaderno && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent))

export const isDesktopWin = Boolean(window.quaderno) && !isMac

/**
 * Shortcut written as on Windows ("Ctrl+K", "Ctrl Shift M", "Alt+←") in the
 * form of the current system: on Mac "⌘K", "⌘⇧M", "⌥←".
 */
export function kbd(text: string): string {
  if (!isMac) return text
  return text
    .replace(/Ctrl[+ ]?/g, '⌘')
    .replace(/Shift[+ ]?/g, '⇧')
    .replace(/Alt[+ ]?/g, '⌥')
}

/** Key combination for back/forward in the page history. */
export const BACK_KEY = isMac ? '⌘[' : 'Alt+←'
export const FORWARD_KEY = isMac ? '⌘]' : 'Alt+→'
