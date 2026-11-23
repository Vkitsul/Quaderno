import fs from 'node:fs/promises'
import { existsSync, readFileSync, type Stats } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { AssetMeta, IndexPatch, PageContent, PageMeta, StudySession, SyncMessage } from '@shared/types'

/**
 * Vault on disk.
 *
 * The whole notebook lives in a normal folder, readable and copyable:
 *
 *   Quaderno/
 *     quaderno.json          folder format
 *     meta/<id>.json         metadata of each page (title, position, status…)
 *     pages/<id>.json        content of each page
 *     search/<id>.txt        plain text of each page, for search
 *     assets/<id>.<ext>      uploaded images and PDFs
 *     assets/meta/<id>.json  original name and type of each file
 *     pdftext/<id>.txt       text extracted from PDFs, for search
 *     stats/<computer>.json  study sessions, one file per computer
 *
 * One file per thing because the folder can be kept in Google Drive (or
 * OneDrive, iCloud…) and used from several computers: two computers changing
 * different pages write different files and never erase each other's work.
 * What arrives from the other computer is found by `scan()`.
 *
 * Up to version 0.3 metadata, search text and the file list lived in a single
 * file each (index.json, search.json, assets/assets.json): they are split on
 * the first opening, and the old files stay where they are.
 */

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/

/** Folder format, written to quaderno.json. */
const FORMAT = 2

const DIRS = {
  meta: 'meta',
  pages: 'pages',
  search: 'search',
  assets: 'assets',
  assetsMeta: path.join('assets', 'meta'),
  text: 'pdftext',
  stats: 'stats'
}

const EXT_BY_MIME: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
  'image/bmp': '.bmp',
  'image/avif': '.avif'
}

type StoredAsset = AssetMeta & { file: string }

/** A `<id><ext>` file of a folder, with date and size. */
interface Entry {
  id: string
  file: string
  stamp: string
}

function assertId(id: string): void {
  if (!ID_RE.test(id)) throw new Error(`Invalid identifier: ${id}`)
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms))
}

const stampOf = (st: Stats): string => `${st.mtimeMs}:${st.size}`
const json = <T>(raw: string): T => JSON.parse(raw) as T
const text = (raw: string): string => raw
const sessionsOf = (raw: string): StudySession[] => json<{ sessions?: StudySession[] }>(raw).sessions ?? []

function publicMeta(meta: StoredAsset): AssetMeta {
  const { file: _file, ...pub } = meta
  return pub
}

export class Vault {
  private readonly queues = new Map<string, Promise<unknown>>()
  /**
   * Date and size of each file as they were the last time the app read or
   * wrote it: if they change without the app touching it, the file came from
   * another computer.
   */
  private readonly stamps = new Map<string, string>()
  private assets = new Map<string, StoredAsset>()
  /**
   * In-memory copies shared by all windows: page index, search text, contents
   * already read or just saved. Every window reads from here, so it sees right
   * away what another one has just written.
   */
  private index = new Map<string, PageMeta>()
  /** New folder: the first window creates the welcome page. */
  private fresh = false
  private search: Record<string, string> = {}
  /** Search texts changed and not yet written. */
  private readonly searchDirty = new Set<string>()
  private searchTimer: ReturnType<typeof setTimeout> | null = null
  private contents = new Map<string, PageContent>()
  /** Study sessions of every computer; `own` are this computer's, which has its own file. */
  private readonly sessions = new Map<string, StudySession>()
  private own: StudySession[] = []

  /** `device` tells this computer apart from the others using the same folder. */
  constructor(
    readonly root: string,
    private readonly device: string
  ) {
    assertId(device)
  }

  get assetsDir(): string {
    return path.join(this.root, DIRS.assets)
  }

  private file(dir: string, id: string, ext: string): string {
    assertId(id)
    return path.join(this.root, dir, `${id}${ext}`)
  }

  async init(): Promise<void> {
    await Promise.all(Object.values(DIRS).map((d) => fs.mkdir(path.join(this.root, d), { recursive: true })))
    const formatFile = path.join(this.root, 'quaderno.json')
    const marker = await this.readJson<{ format?: number }>(formatFile)
    const migrated = marker ? false : await this.migrate()

    const [metas, texts, assets, stats] = await Promise.all([
      this.readAll(DIRS.meta, '.json', json<PageMeta>),
      this.readAll(DIRS.search, '.txt', text),
      this.readAll(DIRS.assetsMeta, '.json', json<StoredAsset>),
      this.readAll(DIRS.stats, '.json', sessionsOf),
      // Page contents and PDF texts are read when needed: for now it is enough to know how they were.
      this.stampAll(DIRS.pages, '.json'),
      this.stampAll(DIRS.text, '.txt')
    ])
    this.index = metas
    this.search = Object.fromEntries(texts)
    this.assets = assets
    // stats.json: the sessions recorded before version 0.4.
    const old = await this.readJson<{ sessions?: StudySession[] }>(path.join(this.root, 'stats.json'))
    for (const s of [...(old?.sessions ?? []), ...[...stats.values()].flat()]) this.sessions.set(s.id, s)
    this.own = stats.get(this.device) ?? []

    this.fresh = !marker && !migrated && metas.size === 0
    if (!marker) await this.writeJson(formatFile, { format: FORMAT })
  }

  /**
   * Folder of the versions up to 0.3: index, search and file list are split
   * into one file per page, leaving the old ones in place. A file already
   * present wins: another computer that already did this step may have
   * written it. Tells whether there was a notebook to convert.
   */
  private async migrate(): Promise<boolean> {
    const [index, search, assets] = await Promise.all([
      this.readJson<{ pages?: PageMeta[] }>(path.join(this.root, 'index.json')),
      this.readJson<Record<string, string>>(path.join(this.root, 'search.json')),
      this.readJson<StoredAsset[]>(path.join(this.assetsDir, 'assets.json'))
    ])
    const put = (file: string, data: string): Promise<void> =>
      existsSync(file) ? Promise.resolve() : this.writeAtomic(file, data)
    await Promise.all([
      ...(index?.pages ?? []).filter((p) => ID_RE.test(p.id)).map((p) => put(this.file(DIRS.meta, p.id, '.json'), JSON.stringify(p))),
      ...Object.entries(search ?? {})
        .filter(([id]) => ID_RE.test(id))
        .map(([id, t]) => put(this.file(DIRS.search, id, '.txt'), t)),
      ...(assets ?? []).filter((a) => ID_RE.test(a.id)).map((a) => put(this.file(DIRS.assetsMeta, a.id, '.json'), JSON.stringify(a)))
    ])
    return Boolean(index)
  }

  /** Writes what is still pending (before quitting). */
  async flush(): Promise<void> {
    if (this.searchDirty.size) await this.writeSearch().catch(() => undefined)
    await Promise.all([...this.queues.values()].map((p) => p.catch(() => undefined)))
  }

  // --- Safe writes ------------------------------------------------------------

  /**
   * Writes to the same file are queued: two close saves of the same page
   * must never interleave.
   */
  private enqueue<T>(key: string, task: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(key) ?? Promise.resolve()
    const next = prev.catch(() => undefined).then(task)
    this.queues.set(key, next)
    void next.finally(() => {
      if (this.queues.get(key) === next) this.queues.delete(key)
    })
    return next
  }

  /**
   * Atomic write: a temporary file is written and renamed over the original.
   * If the computer shuts down halfway the old version remains, never a
   * truncated file.
   */
  private writeAtomic(file: string, data: string | Buffer): Promise<void> {
    return this.enqueue(file, async () => {
      const tmp = `${file}.${process.pid}.tmp`
      await fs.writeFile(tmp, data)
      for (let attempt = 0; ; attempt++) {
        try {
          await fs.rename(tmp, file)
          break
        } catch (err) {
          const code = (err as NodeJS.ErrnoException).code
          if (code !== 'EPERM' && code !== 'EBUSY' && code !== 'EACCES') {
            await fs.rm(tmp, { force: true })
            throw err
          }
          // On Windows antivirus and indexer sometimes keep the file open for a
          // few milliseconds: retry before giving up.
          if (attempt < 6) {
            await sleep(40 * (attempt + 1))
            continue
          }
          // Some virtual disks (Google Drive on Windows) do not allow renaming a
          // file over another one: write it directly.
          await fs.rm(tmp, { force: true })
          await fs.writeFile(file, data)
          break
        }
      }
      const st = await fs.stat(file).catch(() => null)
      if (st) this.stamps.set(file, stampOf(st))
    })
  }

  private removeFile(file: string): Promise<void> {
    return this.enqueue(file, async () => {
      await fs.rm(file, { force: true })
      this.stamps.delete(file)
    })
  }

  private async readJson<T>(file: string): Promise<T | null> {
    try {
      return JSON.parse(await fs.readFile(file, 'utf8')) as T
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw err
    }
  }

  private writeJson(file: string, data: unknown): Promise<void> {
    return this.writeAtomic(file, JSON.stringify(data))
  }

  // --- Reading folders --------------------------------------------------------

  /** `<id><ext>` files of a folder; null if the folder cannot be read. */
  private async list(dir: string, ext: string): Promise<Entry[] | null> {
    const abs = path.join(this.root, dir)
    let names: string[]
    try {
      names = await fs.readdir(abs)
    } catch {
      return null
    }
    const entries = await Promise.all(
      names.map(async (name): Promise<Entry | null> => {
        const id = name.slice(0, -ext.length)
        if (!name.endsWith(ext) || !ID_RE.test(id)) return null
        const file = path.join(abs, name)
        try {
          const st = await fs.stat(file)
          return st.isFile() ? { id, file, stamp: stampOf(st) } : null
        } catch {
          return null
        }
      })
    )
    return entries.filter((e): e is Entry => e !== null)
  }

  /** Reads a file; if it cannot be read or parsed (it is still arriving) it will be retried. */
  private async readEntry<T>(e: Entry, parse: (raw: string) => T): Promise<{ raw: string; value: T } | null> {
    try {
      const raw = await fs.readFile(e.file, 'utf8')
      const value = parse(raw)
      this.stamps.set(e.file, e.stamp)
      return { raw, value }
    } catch {
      return null
    }
  }

  private async readAll<T>(dir: string, ext: string, parse: (raw: string) => T): Promise<Map<string, T>> {
    const out = new Map<string, T>()
    await Promise.all(
      ((await this.list(dir, ext)) ?? []).map(async (e) => {
        const read = await this.readEntry(e, parse)
        if (read) out.set(e.id, read.value)
      })
    )
    return out
  }

  private async stampAll(dir: string, ext: string): Promise<void> {
    for (const e of (await this.list(dir, ext)) ?? []) this.stamps.set(e.file, e.stamp)
  }

  /**
   * Files of a folder changed or gone without the app touching them. Null if
   * the folder cannot be read (Google Drive closed, disk unplugged…): better
   * not to conclude that everything was deleted.
   */
  private async changes(dir: string, ext: string): Promise<{ changed: Entry[]; gone: Entry[] } | null> {
    const entries = await this.list(dir, ext)
    if (!entries) return null
    const prefix = path.join(this.root, dir) + path.sep
    const seen = new Set(entries.map((e) => e.file))
    const changed = entries.filter((e) => !this.queues.has(e.file) && this.stamps.get(e.file) !== e.stamp)
    let gone: Entry[] = []
    for (const [file, stamp] of this.stamps) {
      if (!file.startsWith(prefix) || !file.endsWith(ext) || seen.has(file) || this.queues.has(file)) continue
      gone.push({ id: path.basename(file, ext), file, stamp })
    }
    // A folder suddenly emptied suggests a disk that does not respond rather than many deletions.
    if (!entries.length && gone.length > 1) gone = []
    return { changed, gone }
  }

  /**
   * Looks for what changed in the folder by the hand of another computer
   * (arrived through Google Drive, OneDrive…) and updates the in-memory copies.
   * Returns the messages to update the windows with.
   *
   * A file the app is writing, or has changed and not yet written, stays as it
   * is: the change made here is the most recent.
   */
  async scan(): Promise<SyncMessage[]> {
    const out: SyncMessage[] = []
    const [meta, pages, search, texts, assets, stats] = await Promise.all([
      this.changes(DIRS.meta, '.json'),
      this.changes(DIRS.pages, '.json'),
      this.changes(DIRS.search, '.txt'),
      this.changes(DIRS.text, '.txt'),
      this.changes(DIRS.assetsMeta, '.json'),
      this.changes(DIRS.stats, '.json')
    ])

    if (meta) {
      const patch: IndexPatch = { upsert: [], remove: [] }
      for (const e of meta.changed) {
        const read = await this.readEntry(e, json<PageMeta>)
        if (!read || this.queues.has(e.file) || read.raw === JSON.stringify(this.index.get(e.id))) continue
        this.index.set(e.id, read.value)
        patch.upsert.push(read.value)
      }
      for (const e of meta.gone) {
        this.stamps.delete(e.file)
        if (this.index.delete(e.id)) patch.remove.push(e.id)
      }
      if (patch.upsert.length || patch.remove.length) {
        this.fresh = false
        out.push({ type: 'index', patch })
      }
    }

    if (pages) {
      for (const e of pages.changed) {
        // Never opened here: just notify (a window that found it empty reads it again).
        if (!this.contents.has(e.id)) {
          this.stamps.set(e.file, e.stamp)
          out.push({ type: 'content', id: e.id })
          continue
        }
        const read = await this.readEntry(e, json<PageContent>)
        if (!read || this.queues.has(e.file) || read.raw === JSON.stringify(this.contents.get(e.id))) continue
        this.contents.set(e.id, read.value)
        out.push({ type: 'content', id: e.id })
      }
      for (const e of pages.gone) {
        this.stamps.delete(e.file)
        this.contents.delete(e.id)
      }
    }

    if (search) {
      const patch: Record<string, string | null> = {}
      for (const e of search.changed) {
        const read = await this.readEntry(e, text)
        if (!read || this.queues.has(e.file) || this.searchDirty.has(e.id) || read.value === this.search[e.id]) continue
        this.search[e.id] = read.value
        patch[e.id] = read.value
      }
      for (const e of search.gone) {
        this.stamps.delete(e.file)
        if (this.searchDirty.has(e.id) || this.search[e.id] === undefined) continue
        delete this.search[e.id]
        patch[e.id] = null
      }
      if (Object.keys(patch).length) out.push({ type: 'search', patch })
    }

    if (texts) {
      for (const e of texts.changed) {
        const read = await this.readEntry(e, text)
        if (read && !this.queues.has(e.file)) out.push({ type: 'pdftext', id: e.id, text: read.value })
      }
      for (const e of texts.gone) {
        this.stamps.delete(e.file)
        out.push({ type: 'pdftext', id: e.id, text: null })
      }
    }

    if (assets) {
      for (const e of assets.changed) {
        const read = await this.readEntry(e, json<StoredAsset>)
        if (read && !this.queues.has(e.file)) this.assets.set(e.id, read.value)
      }
      for (const e of assets.gone) {
        this.stamps.delete(e.file)
        this.assets.delete(e.id)
      }
    }

    if (stats) {
      for (const e of stats.changed) {
        // This computer's file is written only by this computer.
        if (e.id === this.device) {
          this.stamps.set(e.file, e.stamp)
          continue
        }
        for (const session of (await this.readEntry(e, sessionsOf))?.value ?? []) {
          if (this.sessions.has(session.id)) continue
          this.sessions.set(session.id, session)
          out.push({ type: 'session', session })
        }
      }
      for (const e of stats.gone) this.stamps.delete(e.file)
    }

    return out
  }

  // --- Pages ------------------------------------------------------------------

  /** null only at the very first start, when the notebook does not exist yet. */
  loadIndex(): PageMeta[] | null {
    return this.fresh && !this.index.size ? null : [...this.index.values()]
  }

  /**
   * Applies a window's changes page by page: two windows (or two computers)
   * touching different pages never erase each other's work.
   */
  async patchIndex(patch: IndexPatch): Promise<void> {
    const writes: Promise<void>[] = []
    for (const p of patch.upsert) {
      const same = JSON.stringify(this.index.get(p.id)) === JSON.stringify(p)
      this.index.set(p.id, p)
      if (!same) writes.push(this.writeJson(this.file(DIRS.meta, p.id, '.json'), p))
    }
    for (const id of patch.remove) {
      this.index.delete(id)
      writes.push(this.removeFile(this.file(DIRS.meta, id, '.json')))
    }
    this.fresh = false
    await Promise.all(writes)
  }

  async loadContent(id: string): Promise<PageContent | null> {
    const hit = this.contents.get(id)
    if (hit) return hit
    const data = await this.readJson<PageContent>(this.file(DIRS.pages, id, '.json'))
    if (data) this.contents.set(id, data)
    return data
  }

  saveContent(id: string, content: PageContent): Promise<void> {
    const data = JSON.stringify(content)
    // Nothing to write: a file rewritten unchanged would still have to be synced.
    if (data === JSON.stringify(this.contents.get(id))) return Promise.resolve()
    this.contents.set(id, content)
    return this.writeAtomic(this.file(DIRS.pages, id, '.json'), data)
  }

  deleteContent(id: string): Promise<void> {
    this.contents.delete(id)
    return this.removeFile(this.file(DIRS.pages, id, '.json'))
  }

  loadSearch(): Record<string, string> {
    return { ...this.search }
  }

  /** The search text changes often: it is written to disk calmly. */
  patchSearch(patch: Record<string, string | null>): void {
    for (const [id, t] of Object.entries(patch)) {
      if (!ID_RE.test(id)) continue
      if (t === null) delete this.search[id]
      else this.search[id] = t
      this.searchDirty.add(id)
    }
    if (this.searchTimer) clearTimeout(this.searchTimer)
    this.searchTimer = setTimeout(() => {
      void this.writeSearch().catch((err) => console.error('Search text not saved', err))
    }, 1500)
  }

  private async writeSearch(): Promise<void> {
    if (this.searchTimer) clearTimeout(this.searchTimer)
    this.searchTimer = null
    const ids = [...this.searchDirty]
    this.searchDirty.clear()
    await Promise.all(
      ids.map((id) => {
        const file = this.file(DIRS.search, id, '.txt')
        const t = this.search[id]
        return t === undefined ? this.removeFile(file) : this.writeAtomic(file, t)
      })
    )
  }

  // --- Study sessions -----------------------------------------------------------

  async loadData(name: string): Promise<unknown> {
    if (name !== 'stats') throw new Error(`Unknown data file: ${name}`)
    return { version: 1, sessions: [...this.sessions.values()] }
  }

  /** Adds a study session: every window has its own timer, the log is one per computer. */
  appendSession(session: StudySession): Promise<void> {
    this.sessions.set(session.id, session)
    this.own.push(session)
    return this.writeJson(this.file(DIRS.stats, this.device, '.json'), { version: 1, sessions: this.own })
  }

  // --- PDF text ---------------------------------------------------------------

  savePdfText(id: string, t: string): Promise<void> {
    return this.writeAtomic(this.file(DIRS.text, id, '.txt'), t)
  }

  async loadPdfTexts(): Promise<Record<string, string>> {
    return Object.fromEntries(await this.readAll(DIRS.text, '.txt', text))
  }

  deletePdfText(id: string): Promise<void> {
    return this.removeFile(this.file(DIRS.text, id, '.txt'))
  }

  // --- Uploaded files ---------------------------------------------------------

  async putAsset(data: Buffer, name: string, mime: string): Promise<AssetMeta> {
    const id = randomUUID().replace(/-/g, '').slice(0, 20)
    const fromName = path.extname(name).toLowerCase()
    const ext = EXT_BY_MIME[mime] ?? (/^\.[a-z0-9]{1,5}$/.test(fromName) ? fromName : '.bin')
    const file = `${id}${ext}`
    await fs.writeFile(path.join(this.assetsDir, file), data)
    const meta: StoredAsset = { id, name, mime, size: data.length, createdAt: Date.now(), file }
    this.assets.set(id, meta)
    await this.writeJson(this.file(DIRS.assetsMeta, id, '.json'), meta)
    return publicMeta(meta)
  }

  /**
   * Imports a file from disk. If the same file (name and size) is already in
   * the vault it is reused: opening the same PDF twice from File Explorer does
   * not create duplicates.
   */
  async importFile(filePath: string, mime: string): Promise<AssetMeta> {
    const name = path.basename(filePath)
    const { size } = await fs.stat(filePath)
    const same = [...this.assets.values()].find((a) => a.name === name && a.size === size)
    if (same) return publicMeta(same)
    return this.putAsset(await fs.readFile(filePath), name, mime)
  }

  assetMeta(id: string): AssetMeta | null {
    if (!this.assetPath(id)) return null
    const meta = this.assets.get(id)
    return meta ? publicMeta(meta) : null
  }

  assetPath(id: string): string | null {
    if (!ID_RE.test(id)) return null
    let meta = this.assets.get(id)
    if (!meta) {
      // Just arrived from another computer, before scan() finds it.
      try {
        meta = json<StoredAsset>(readFileSync(this.file(DIRS.assetsMeta, id, '.json'), 'utf8'))
        this.assets.set(id, meta)
      } catch {
        return null
      }
    }
    return path.join(this.assetsDir, path.basename(meta.file))
  }

  /** Like assetPath, but waits a little for a file still arriving from another computer. */
  async waitForAsset(id: string, ms = 10000): Promise<string | null> {
    for (const until = Date.now() + ms; ; await sleep(500)) {
      const file = this.assetPath(id)
      if (file && existsSync(file)) return file
      if (Date.now() > until) return null
    }
  }

  async deleteAsset(id: string): Promise<void> {
    const file = this.assetPath(id)
    if (!file) return
    this.assets.delete(id)
    await fs.rm(file, { force: true })
    await this.removeFile(this.file(DIRS.assetsMeta, id, '.json'))
  }
}
