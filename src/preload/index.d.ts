import type { QuadernoApi } from '@shared/ipc'

declare global {
  interface Window {
    /** Presente solo nell'app desktop; nel browser è `undefined`. */
    quaderno?: QuadernoApi
  }
}

export {}
