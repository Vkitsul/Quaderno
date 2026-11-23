import { app } from 'electron'
import { watch, type FSWatcher } from 'node:fs'
import type { Vault } from './vault'
import type { WindowManager } from './windows'

/**
 * Keeps an eye on the notebook folder: when Google Drive (or another
 * service) brings the changes made on another computer, the windows update
 * by themselves.
 *
 * System notifications do not always arrive from cloud service folders (on
 * Windows Google Drive is a virtual disk): besides listening to them, the
 * folder is checked every few seconds anyway, and right away when the app
 * comes back into focus.
 */

const INTERVAL = 4000

export function startSync(vault: Vault, windows: WindowManager): () => void {
  let running = false
  let again = false
  let soonTimer: ReturnType<typeof setTimeout> | null = null

  const run = async (): Promise<void> => {
    if (running) {
      again = true
      return
    }
    running = true
    try {
      for (const msg of await vault.scan()) windows.broadcast(msg)
    } catch (err) {
      console.error('Sync', err)
    } finally {
      running = false
    }
    if (again) {
      again = false
      soon()
    }
  }

  const soon = (): void => {
    if (soonTimer) clearTimeout(soonTimer)
    soonTimer = setTimeout(() => {
      soonTimer = null
      void run()
    }, 400)
  }

  const interval = setInterval(() => void run(), INTERVAL)
  app.on('browser-window-focus', soon)

  let watcher: FSWatcher | null = null
  try {
    watcher = watch(vault.root, { recursive: true }, soon)
    watcher.on('error', () => {
      watcher?.close()
      watcher = null
    })
  } catch {
    // A disk that sends no notifications: the periodic check is enough.
  }

  return () => {
    clearInterval(interval)
    if (soonTimer) clearTimeout(soonTimer)
    app.off('browser-window-focus', soon)
    watcher?.close()
  }
}
