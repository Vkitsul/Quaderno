import { createStore, del, entries, get, set, type UseStore } from 'idb-keyval'
import { ASSET_SCHEME } from '@shared/ipc'
import type { AssetMeta, IndexPatch, PageContent, PageMeta, StudySession, VaultInfo, WindowThemeColors } from '@shared/types'
import { newId } from './ids'

/**
 * Access to the notebook's data.
 *
 * In the desktop app everything goes through the main process and ends up in
 * a folder on disk; in the browser (web version and test bench) IndexedDB is
 * used. The rest of the interface only knows this common interface.
 */
export interface Storage {
  info(): Promise<VaultInfo>
  loadIndex(): Promise<PageMeta[] | null>
  /** Saves only the changed (or removed) pages: the other windows receive the same change. */
  patchIndex(patch: IndexPatch): Promise<void>
  loadContent(id: string): Promise<PageContent | null>
  saveContent(id: string, content: PageContent): Promise<void>
  deleteContent(id: string): Promise<void>
  loadSearch(): Promise<Record<string, string>>
  /** Search text of the given pages (null removes it). */
  patchSearch(patch: Record<string, string | null>): Promise<void>
  /** Side JSON data in the notebook folder (study sessions). */
  loadData(name: 'stats'): Promise<unknown>
  appendSession(session: StudySession): Promise<void>
  /** Text extracted from a PDF (pages separated by the form feed character, \f). */
  savePdfText(id: string, text: string): Promise<void>
  loadPdfTexts(): Promise<Record<string, string>>
  deletePdfText(id: string): Promise<void>
  putAsset(file: Blob, name: string): Promise<AssetMeta>
  assetMeta(id: string): Promise<AssetMeta | null>
  /** URL usable in `<img src>` and by pdf.js. */
  assetUrl(id: string): Promise<string>
  deleteAsset(id: string): Promise<void>
  revealAsset?(id: string): Promise<void>
  openVaultFolder?(): Promise<void>
  loadSettings(): Promise<Record<string, unknown> | null>
  saveSettings(settings: Record<string, unknown>): Promise<void>
  setTitleBar?(colors: WindowThemeColors): Promise<void>
  openExternal(url: string): Promise<void>
  chooseVault?(): Promise<{ path: string; existing: boolean } | null>
  relaunch?(): Promise<void>
}

function guessMime(file: Blob, name: string): string {
  if (file.type) return file.type
  const ext = name.toLowerCase().split('.').pop() ?? ''
  const map: Record<string, string> = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    webp: 'image/webp',
    svg: 'image/svg+xml',
    bmp: 'image/bmp',
    avif: 'image/avif'
  }
  return map[ext] ?? 'application/octet-stream'
}

// --- Desktop app -----------------------------------------------------------------

function electronStorage(api: NonNullable<Window['quaderno']>): Storage {
  return {
    info: () => api.vaultInfo(),
    loadIndex: () => api.loadIndex(),
    patchIndex: (patch) => api.patchIndex(patch),
    loadContent: (id) => api.loadContent(id),
    saveContent: (id, content) => api.saveContent(id, content),
    deleteContent: (id) => api.deleteContent(id),
    loadSearch: () => api.loadSearch(),
    patchSearch: (patch) => api.patchSearch(patch),
    loadData: (name) => api.loadData(name),
    appendSession: (session) => api.appendSession(session),
    savePdfText: (id, text) => api.savePdfText(id, text),
    loadPdfTexts: () => api.loadPdfTexts(),
    deletePdfText: (id) => api.deletePdfText(id),
    async putAsset(file, name) {
      const data = new Uint8Array(await file.arrayBuffer())
      return api.putAsset(data, name, guessMime(file, name))
    },
    assetMeta: (id) => api.assetMeta(id),
    assetUrl: async (id) => `${ASSET_SCHEME}://vault/${encodeURIComponent(id)}`,
    deleteAsset: (id) => api.deleteAsset(id),
    revealAsset: (id) => api.revealAsset(id),
    openVaultFolder: () => api.openVaultFolder(),
    loadSettings: () => api.loadSettings(),
    saveSettings: (s) => api.saveSettings(s),
    setTitleBar: (c) => api.setTitleBar(c),
    openExternal: (url) => api.openExternal(url),
    chooseVault: () => api.chooseVault(),
    relaunch: () => api.relaunch()
  }
}

// --- Browser -------------------------------------------------------------------

function browserStorage(): Storage {
  const kv: UseStore = createStore('quaderno-data', 'kv')
  const blobs: UseStore = createStore('quaderno-assets', 'assets')
  const urls = new Map<string, string>()
  // In-memory copies of index and search text: changes arrive piece by piece.
  let index: Map<string, PageMeta> | null = null
  let search: Record<string, string> | null = null
  const loadIndexMap = async (): Promise<Map<string, PageMeta> | null> => {
    if (index) return index
    const list = await get<PageMeta[]>('index', kv)
    if (list) index = new Map(list.map((p) => [p.id, p]))
    return index
  }
  const loadSearchMap = async (): Promise<Record<string, string>> => {
    search ??= (await get<Record<string, string>>('search', kv)) ?? {}
    return search
  }

  return {
    info: async () => ({ path: null, kind: 'browser' }),
    async loadIndex() {
      const map = await loadIndexMap()
      return map ? [...map.values()] : null
    },
    async patchIndex(patch) {
      const map = (await loadIndexMap()) ?? (index = new Map())
      for (const p of patch.upsert) map.set(p.id, p)
      for (const id of patch.remove) map.delete(id)
      await set('index', [...map.values()], kv)
    },
    loadContent: async (id) => (await get<PageContent>(`page:${id}`, kv)) ?? null,
    saveContent: (id, content) => set(`page:${id}`, content, kv),
    deleteContent: (id) => del(`page:${id}`, kv),
    loadSearch: async () => ({ ...(await loadSearchMap()) }),
    async patchSearch(patch) {
      const map = await loadSearchMap()
      for (const [id, text] of Object.entries(patch)) {
        if (text === null) delete map[id]
        else map[id] = text
      }
      await set('search', map, kv)
    },
    loadData: async (name) => (await get(`data:${name}`, kv)) ?? null,
    async appendSession(session) {
      const data = (await get<{ sessions?: StudySession[] }>('data:stats', kv)) ?? {}
      await set('data:stats', { version: 1, sessions: [...(data.sessions ?? []), session] }, kv)
    },
    savePdfText: (id, text) => set(`pdftext:${id}`, text, kv),
    async loadPdfTexts() {
      const out: Record<string, string> = {}
      const all = await entries<string, string>(kv)
      for (const [k, v] of all) {
        if (typeof k === 'string' && k.startsWith('pdftext:')) out[k.slice(8)] = v
      }
      return out
    },
    deletePdfText: (id) => del(`pdftext:${id}`, kv),
    async putAsset(file, name) {
      const meta: AssetMeta = {
        id: newId(),
        name,
        mime: guessMime(file, name),
        size: file.size,
        createdAt: Date.now()
      }
      await set(meta.id, { meta, blob: file }, blobs)
      return meta
    },
    async assetMeta(id) {
      const rec = await get<{ meta: AssetMeta }>(id, blobs)
      return rec?.meta ?? null
    },
    async assetUrl(id) {
      const cached = urls.get(id)
      if (cached) return cached
      const rec = await get<{ meta: AssetMeta; blob: Blob }>(id, blobs)
      if (!rec) throw new Error('File not found')
      const blob = rec.blob.type ? rec.blob : new Blob([rec.blob], { type: rec.meta.mime })
      const url = URL.createObjectURL(blob)
      urls.set(id, url)
      return url
    },
    async deleteAsset(id) {
      const url = urls.get(id)
      if (url) URL.revokeObjectURL(url)
      urls.delete(id)
      await del(id, blobs)
    },
    loadSettings: async () => {
      try {
        const raw = localStorage.getItem('quaderno:settings')
        return raw ? (JSON.parse(raw) as Record<string, unknown>) : null
      } catch {
        return null
      }
    },
    saveSettings: async (s) => {
      try {
        localStorage.setItem('quaderno:settings', JSON.stringify(s))
      } catch {
        // Browser storage not available: preferences last only for this session.
      }
    },
    openExternal: async (url) => {
      window.open(url, '_blank', 'noopener')
    }
  }
}

export const storage: Storage = window.quaderno ? electronStorage(window.quaderno) : browserStorage()
export const isDesktop = Boolean(window.quaderno)
