import type { QuadernoApi } from '@shared/ipc'

declare global {
  interface Window {
    /** Present only in the desktop app; `undefined` in the browser. */
    quaderno?: QuadernoApi
  }
}

export {}
