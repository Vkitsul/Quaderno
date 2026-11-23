import { contextBridge, ipcRenderer } from 'electron'
import { CHANNELS, type QuadernoApi } from '@shared/ipc'
import type { AssetMeta, SyncMessage } from '@shared/types'

/**
 * Bridge between renderer and main: the renderer only sees these functions,
 * never raw `ipcRenderer` or Node.
 */
function subscribe<T>(channel: string, handler: (payload: T) => void): () => void {
  const listener = (_e: unknown, payload: T): void => handler(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: QuadernoApi = {
  platform: process.platform,
  vaultInfo: () => ipcRenderer.invoke(CHANNELS.vaultInfo),
  loadIndex: () => ipcRenderer.invoke(CHANNELS.loadIndex),
  patchIndex: (patch) => ipcRenderer.invoke(CHANNELS.patchIndex, patch),
  loadContent: (id) => ipcRenderer.invoke(CHANNELS.loadContent, id),
  saveContent: (id, content) => ipcRenderer.invoke(CHANNELS.saveContent, id, content),
  deleteContent: (id) => ipcRenderer.invoke(CHANNELS.deleteContent, id),
  loadSearch: () => ipcRenderer.invoke(CHANNELS.loadSearch),
  patchSearch: (patch) => ipcRenderer.invoke(CHANNELS.patchSearch, patch),
  loadData: (name) => ipcRenderer.invoke(CHANNELS.loadData, name),
  appendSession: (session) => ipcRenderer.invoke(CHANNELS.appendSession, session),
  putAsset: (data, name, mime) => ipcRenderer.invoke(CHANNELS.putAsset, data, name, mime),
  assetMeta: (id) => ipcRenderer.invoke(CHANNELS.assetMeta, id),
  deleteAsset: (id) => ipcRenderer.invoke(CHANNELS.deleteAsset, id),
  revealAsset: (id) => ipcRenderer.invoke(CHANNELS.revealAsset, id),
  openVaultFolder: () => ipcRenderer.invoke(CHANNELS.openVaultFolder),
  loadSettings: () => ipcRenderer.invoke(CHANNELS.loadSettings),
  saveSettings: (settings) => ipcRenderer.invoke(CHANNELS.saveSettings, settings),
  setTitleBar: (colors) => ipcRenderer.invoke(CHANNELS.setTitleBar, colors),
  openExternal: (url) => ipcRenderer.invoke(CHANNELS.openExternal, url),
  onBeforeClose(handler) {
    const listener = (_e: unknown, info?: { last: boolean }): void => {
      void handler(info ?? { last: true })
        .catch(() => undefined)
        .finally(() => ipcRenderer.send(CHANNELS.readyToClose))
    }
    ipcRenderer.on(CHANNELS.beforeClose, listener)
    return () => ipcRenderer.removeListener(CHANNELS.beforeClose, listener)
  },
  chooseVault: () => ipcRenderer.invoke(CHANNELS.chooseVault),
  relaunch: () => ipcRenderer.invoke(CHANNELS.relaunch),
  savePdfText: (id, text) => ipcRenderer.invoke(CHANNELS.savePdfText, id, text),
  loadPdfTexts: () => ipcRenderer.invoke(CHANNELS.loadPdfTexts),
  deletePdfText: (id) => ipcRenderer.invoke(CHANNELS.deletePdfText, id),
  takeOpenFiles: () => ipcRenderer.invoke(CHANNELS.takeOpenFiles),
  onOpenFiles: (handler) => subscribe<AssetMeta[]>(CHANNELS.openFiles, handler),

  onSync: (handler) => subscribe<SyncMessage>(CHANNELS.sync, handler),
  broadcast: (msg) => ipcRenderer.send(CHANNELS.broadcast, msg),
  windowInit: () => ipcRenderer.invoke(CHANNELS.windowInit),
  reportTabs: (state) => ipcRenderer.send(CHANNELS.reportTabs, state),
  openWindow: (opts) => ipcRenderer.invoke(CHANNELS.openWindow, opts),
  closeWindow: () => ipcRenderer.invoke(CHANNELS.closeWindow),
  focusPage: (pageId, opts) => ipcRenderer.invoke(CHANNELS.focusPage, pageId, opts),
  takePage: (pageId) => ipcRenderer.invoke(CHANNELS.takePage, pageId),
  pageReleased: (requestId) => ipcRenderer.send(CHANNELS.pageReleased, requestId)
}

contextBridge.exposeInMainWorld('quaderno', api)
