import { app, dialog, ipcMain, shell } from 'electron'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { CHANNELS } from '@shared/ipc'
import type { IndexPatch, PageContent, StudySession, WindowThemeColors } from '@shared/types'
import type { Vault } from './vault'
import { TITLEBAR_HEIGHT, type WindowManager } from './windows'
import { readConfig, writeConfig } from './config'

const settingsFile = (): string => path.join(app.getPath('userData'), 'settings.json')

/**
 * Canali tra le finestre e l'archivio. Ogni scrittura fatta da una finestra
 * viene annunciata alle altre, che aggiornano ciò che mostrano.
 */
export function registerIpc(vault: Vault, windows: WindowManager, takePendingFiles: () => string[]): void {
  ipcMain.handle(CHANNELS.vaultInfo, () => ({ path: vault.root, kind: 'disk' }))

  ipcMain.handle(CHANNELS.loadIndex, () => vault.loadIndex())
  ipcMain.handle(CHANNELS.patchIndex, async (e, patch: IndexPatch) => {
    await vault.patchIndex(patch)
    windows.broadcast({ type: 'index', patch }, e.sender)
  })

  ipcMain.handle(CHANNELS.loadContent, (_e, id: string) => vault.loadContent(id))
  ipcMain.handle(CHANNELS.saveContent, async (e, id: string, content: PageContent) => {
    await vault.saveContent(id, content)
    windows.broadcast({ type: 'content', id }, e.sender)
  })
  ipcMain.handle(CHANNELS.deleteContent, async (e, id: string) => {
    await vault.deleteContent(id)
    windows.broadcast({ type: 'content', id }, e.sender)
  })

  ipcMain.handle(CHANNELS.loadSearch, () => vault.loadSearch())
  ipcMain.handle(CHANNELS.patchSearch, (e, patch: Record<string, string | null>) => {
    vault.patchSearch(patch)
    windows.broadcast({ type: 'search', patch }, e.sender)
  })

  ipcMain.handle(CHANNELS.savePdfText, async (e, id: string, text: string) => {
    await vault.savePdfText(id, text)
    windows.broadcast({ type: 'pdftext', id, text }, e.sender)
  })
  ipcMain.handle(CHANNELS.loadPdfTexts, () => vault.loadPdfTexts())
  ipcMain.handle(CHANNELS.deletePdfText, async (e, id: string) => {
    await vault.deletePdfText(id)
    windows.broadcast({ type: 'pdftext', id, text: null }, e.sender)
  })

  ipcMain.handle(CHANNELS.loadData, (_e, name: string) => vault.loadData(name))
  ipcMain.handle(CHANNELS.appendSession, async (e, session: StudySession) => {
    await vault.appendSession(session)
    windows.broadcast({ type: 'session', session }, e.sender)
  })

  ipcMain.handle(CHANNELS.putAsset, (_e, data: Uint8Array, name: string, mime: string) =>
    vault.putAsset(Buffer.from(data.buffer, data.byteOffset, data.byteLength), name, mime)
  )
  ipcMain.handle(CHANNELS.assetMeta, (_e, id: string) => vault.assetMeta(id))
  ipcMain.handle(CHANNELS.deleteAsset, (_e, id: string) => vault.deleteAsset(id))
  ipcMain.handle(CHANNELS.revealAsset, (_e, id: string) => {
    const file = vault.assetPath(id)
    if (file) shell.showItemInFolder(file)
  })
  ipcMain.handle(CHANNELS.openVaultFolder, () => shell.openPath(vault.root))

  ipcMain.handle(CHANNELS.loadSettings, async () => {
    try {
      return JSON.parse(await fs.readFile(settingsFile(), 'utf8')) as Record<string, unknown>
    } catch {
      return null
    }
  })
  ipcMain.handle(CHANNELS.saveSettings, async (e, settings: Record<string, unknown>) => {
    await fs.writeFile(settingsFile(), JSON.stringify(settings, null, 2))
    windows.broadcast({ type: 'settings', settings }, e.sender)
  })

  ipcMain.handle(CHANNELS.setTitleBar, (e, colors: WindowThemeColors) => {
    const win = windows.fromSender(e.sender)
    if (!win || process.platform === 'darwin') return
    win.setTitleBarOverlay({ color: colors.background, symbolColor: colors.symbol, height: TITLEBAR_HEIGHT })
    win.setBackgroundColor(colors.background)
  })

  ipcMain.handle(CHANNELS.openExternal, (_e, url: string) => {
    if (/^https?:|^mailto:/i.test(url)) return shell.openExternal(url)
  })

  ipcMain.handle(CHANNELS.chooseVault, async (e) => {
    const win = windows.fromSender(e.sender)
    const options: Electron.OpenDialogOptions = {
      title: 'Scegli la cartella del quaderno',
      buttonLabel: 'Usa questa cartella',
      defaultPath: vault.root,
      properties: ['openDirectory', 'createDirectory']
    }
    const res = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
    const target = res.filePaths[0]
    if (res.canceled || !target || path.resolve(target) === path.resolve(vault.root)) return null
    if (path.resolve(target).startsWith(path.resolve(vault.root) + path.sep)) {
      throw new Error('La nuova cartella non può stare dentro quella attuale.')
    }
    await vault.flush()
    const existing = ['quaderno.json', 'index.json'].some((f) => existsSync(path.join(target, f)))
    // La cartella vecchia resta com'è: si copia, non si sposta, così nulla va perso.
    if (!existing) await fs.cp(vault.root, target, { recursive: true, force: false, errorOnExist: false })
    writeConfig({ ...readConfig(), vaultPath: target })
    return { path: target, existing }
  })

  // I PDF da aprire vengono prima copiati nell'archivio; al renderer basta l'identificatore.
  ipcMain.handle(CHANNELS.takeOpenFiles, async () => {
    const out = []
    for (const file of takePendingFiles()) {
      try {
        out.push(await vault.importFile(file, 'application/pdf'))
      } catch (err) {
        console.error('Impossibile aprire', file, err)
      }
    }
    return out
  })

  ipcMain.handle(CHANNELS.relaunch, async () => {
    await vault.flush()
    windows.saveSessionNow()
    app.relaunch()
    app.exit(0)
  })
}
