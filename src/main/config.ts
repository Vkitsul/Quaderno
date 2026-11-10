import { app } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

/** Configurazione dell'app su questo computer (fuori dalla cartella dei dati). */
interface AppConfig {
  vaultPath?: string
  /** Nome di questo computer nella cartella dei dati (vedi Vault). */
  deviceId?: string
}

export const configFile = (): string => path.join(app.getPath('userData'), 'config.json')

export function readConfig(): AppConfig {
  try {
    return JSON.parse(fs.readFileSync(configFile(), 'utf8')) as AppConfig
  } catch {
    return {}
  }
}

export function writeConfig(cfg: AppConfig): void {
  fs.mkdirSync(path.dirname(configFile()), { recursive: true })
  fs.writeFileSync(configFile(), JSON.stringify(cfg, null, 2))
}

export const defaultVaultPath = (): string => path.join(app.getPath('documents'), 'Quaderno')

/**
 * Di norma "Documenti\Quaderno"; si può spostare dalle impostazioni (per
 * esempio dentro Google Drive). QUADERNO_VAULT la sostituisce, utile per le prove.
 * `missing`: la cartella scelta non c'è (per esempio Google Drive non è ancora partito).
 */
export function resolveVaultPath(): { path: string; missing: boolean } {
  if (process.env.QUADERNO_VAULT) return { path: path.resolve(process.env.QUADERNO_VAULT), missing: false }
  const { vaultPath } = readConfig()
  if (vaultPath) return { path: vaultPath, missing: !fs.existsSync(vaultPath) }
  return { path: defaultVaultPath(), missing: false }
}

/** Identificatore di questo computer, creato la prima volta (nome del computer più qualche lettera a caso). */
export function deviceId(): string {
  const cfg = readConfig()
  if (cfg.deviceId) return cfg.deviceId
  const host = os.hostname().replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 40) || 'computer'
  const id = `${host}-${randomUUID().slice(0, 8)}`
  writeConfig({ ...cfg, deviceId: id })
  return id
}
