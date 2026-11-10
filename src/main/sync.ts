import { app } from 'electron'
import { watch, type FSWatcher } from 'node:fs'
import type { Vault } from './vault'
import type { WindowManager } from './windows'

/**
 * Tiene d'occhio la cartella del quaderno: quando Google Drive (o un altro
 * servizio) porta le modifiche fatte su un altro computer, le finestre si
 * aggiornano da sole.
 *
 * Le notifiche del sistema non arrivano sempre dalle cartelle dei servizi
 * cloud (su Windows Google Drive è un disco virtuale): oltre ad ascoltarle si
 * controlla comunque ogni pochi secondi, e subito quando si torna sull'app.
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
      console.error('Sincronizzazione', err)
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
    // Disco che non manda notifiche: basta il controllo periodico.
  }

  return () => {
    clearInterval(interval)
    if (soonTimer) clearTimeout(soonTimer)
    app.off('browser-window-focus', soon)
    watcher?.close()
  }
}
