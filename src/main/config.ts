import { app } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

/** Configuration of the app on this computer (outside the data folder). */
interface AppConfig {
  vaultPath?: string
  /** Name of this computer in the data folder (see Vault). */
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
 * Normally "Documents\Quaderno"; it can be moved from the settings (for
 * example into Google Drive). QUADERNO_VAULT replaces it, useful for tests.
 * `missing`: the chosen folder is not there (for example Google Drive has not started yet).
 */
export function resolveVaultPath(): { path: string; missing: boolean } {
  if (process.env.QUADERNO_VAULT) return { path: path.resolve(process.env.QUADERNO_VAULT), missing: false }
  const { vaultPath } = readConfig()
  if (vaultPath) return { path: vaultPath, missing: !fs.existsSync(vaultPath) }
  return { path: defaultVaultPath(), missing: false }
}

/** Identifier of this computer, created the first time (computer name plus a few random letters). */
export function deviceId(): string {
  const cfg = readConfig()
  if (cfg.deviceId) return cfg.deviceId
  const host = os.hostname().replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 40) || 'computer'
  const id = `${host}-${randomUUID().slice(0, 8)}`
  writeConfig({ ...cfg, deviceId: id })
  return id
}
