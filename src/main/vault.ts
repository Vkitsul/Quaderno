import fs from 'node:fs/promises'
import { existsSync, readFileSync, type Stats } from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { AssetMeta, IndexPatch, PageContent, PageMeta, StudySession, SyncMessage } from '@shared/types'

/**
 * Archivio su disco.
 *
 * Tutto il quaderno vive in una cartella normale, leggibile e copiabile:
 *
 *   Quaderno/
 *     quaderno.json          formato della cartella
 *     meta/<id>.json         metadati di ogni pagina (titolo, posizione, bollino…)
 *     pages/<id>.json        contenuto di ogni pagina
 *     search/<id>.txt        testo semplice di ogni pagina, per la ricerca
 *     assets/<id>.<ext>      immagini e PDF caricati
 *     assets/meta/<id>.json  nome originale e tipo di ogni file
 *     pdftext/<id>.txt       testo estratto dai PDF, per la ricerca
 *     stats/<computer>.json  sessioni di studio, un file per computer
 *
 * Un file per ogni cosa perché la cartella si può tenere in Google Drive (o
 * OneDrive, iCloud…) e usare da più computer: due computer che cambiano pagine
 * diverse scrivono file diversi e non si cancellano il lavoro a vicenda. Ciò
 * che arriva dall'altro computer lo trova `scan()`.
 *
 * Fino alla versione 0.3 metadati, ricerca ed elenco dei file stavano in un
 * file solo ciascuno (index.json, search.json, assets/assets.json): alla prima
 * apertura si dividono, e i file vecchi restano dove sono.
 */

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/

/** Formato della cartella, scritto in quaderno.json. */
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

/** Un file `<id><ext>` di una cartella, con data e dimensione. */
interface Entry {
  id: string
  file: string
  stamp: string
}

function assertId(id: string): void {
  if (!ID_RE.test(id)) throw new Error(`Identificatore non valido: ${id}`)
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
   * Data e dimensione di ogni file com'erano l'ultima volta che l'app l'ha
   * letto o scritto: se cambiano senza che l'app l'abbia toccato, il file è
   * arrivato da un altro computer.
   */
  private readonly stamps = new Map<string, string>()
  private assets = new Map<string, StoredAsset>()
  /**
   * Copie in memoria condivise da tutte le finestre: indice delle pagine, testo
   * per la ricerca, contenuti già letti o appena salvati. Ogni finestra legge da
   * qui, quindi vede subito ciò che un'altra ha appena scritto.
   */
  private index = new Map<string, PageMeta>()
  /** Cartella nuova: la prima finestra crea la pagina di benvenuto. */
  private fresh = false
  private search: Record<string, string> = {}
  /** Testi per la ricerca cambiati e non ancora scritti. */
  private readonly searchDirty = new Set<string>()
  private searchTimer: ReturnType<typeof setTimeout> | null = null
  private contents = new Map<string, PageContent>()
  /** Sessioni di studio di tutti i computer; `own` sono quelle di questo, che ha il suo file. */
  private readonly sessions = new Map<string, StudySession>()
  private own: StudySession[] = []

  /** `device` distingue questo computer dagli altri che usano la stessa cartella. */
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
      // Contenuti e testi dei PDF si leggono quando servono: per ora basta sapere com'erano.
      this.stampAll(DIRS.pages, '.json'),
      this.stampAll(DIRS.text, '.txt')
    ])
    this.index = metas
    this.search = Object.fromEntries(texts)
    this.assets = assets
    // stats.json: le sessioni registrate prima della versione 0.4.
    const old = await this.readJson<{ sessions?: StudySession[] }>(path.join(this.root, 'stats.json'))
    for (const s of [...(old?.sessions ?? []), ...[...stats.values()].flat()]) this.sessions.set(s.id, s)
    this.own = stats.get(this.device) ?? []

    this.fresh = !marker && !migrated && metas.size === 0
    if (!marker) await this.writeJson(formatFile, { format: FORMAT })
  }

  /**
   * Cartella delle versioni fino alla 0.3: indice, ricerca ed elenco dei file si
   * dividono in un file per pagina, lasciando lì quelli vecchi. Un file già
   * presente vince: può averlo scritto un altro computer che ha già fatto questo
   * passaggio. Dice se c'era un quaderno da convertire.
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

  /** Scrive ciò che è ancora in attesa (prima di uscire). */
  async flush(): Promise<void> {
    if (this.searchDirty.size) await this.writeSearch().catch(() => undefined)
    await Promise.all([...this.queues.values()].map((p) => p.catch(() => undefined)))
  }

  // --- Scritture sicure ------------------------------------------------------

  /**
   * Le scritture sullo stesso file vengono messe in fila: due salvataggi
   * ravvicinati della stessa pagina non devono mai intrecciarsi.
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
   * Scrittura atomica: si scrive un file temporaneo e lo si rinomina sopra
   * l'originale. Se il computer si spegne a metà resta la versione vecchia,
   * mai un file troncato.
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
          // Su Windows antivirus e indicizzatore tengono a volte aperto il file
          // per qualche millisecondo: si riprova prima di arrendersi.
          if (attempt < 6) {
            await sleep(40 * (attempt + 1))
            continue
          }
          // Alcuni dischi virtuali (Google Drive su Windows) non lasciano rinominare
          // un file sopra un altro: lo si riscrive direttamente.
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

  // --- Lettura delle cartelle -------------------------------------------------

  /** File `<id><ext>` di una cartella; null se la cartella non si legge. */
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

  /** Legge un file; se non si legge o non si interpreta (sta ancora arrivando) si riproverà. */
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
   * File di una cartella cambiati o spariti senza che l'app li toccasse. Null
   * se la cartella non si legge (Google Drive chiuso, disco staccato…): meglio
   * non concludere che è stato cancellato tutto.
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
    // Una cartella vuotata di colpo fa pensare più a un disco che non risponde che a tante cancellazioni.
    if (!entries.length && gone.length > 1) gone = []
    return { changed, gone }
  }

  /**
   * Cerca ciò che è cambiato nella cartella per mano di un altro computer
   * (arrivato con Google Drive, OneDrive…) e aggiorna le copie in memoria.
   * Restituisce i messaggi con cui aggiornare le finestre.
   *
   * Un file che l'app sta scrivendo, o che ha cambiato e non ha ancora scritto,
   * resta com'è: la modifica fatta qui è la più recente.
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
        // Mai aperta qui: basta avvisare (una finestra che l'aveva trovata vuota la rilegge).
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
        // Il file di questo computer lo scrive solo questo computer.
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

  // --- Pagine ----------------------------------------------------------------

  /** null solo al primissimo avvio, quando il quaderno non esiste ancora. */
  loadIndex(): PageMeta[] | null {
    return this.fresh && !this.index.size ? null : [...this.index.values()]
  }

  /**
   * Applica le modifiche di una finestra pagina per pagina: due finestre (o due
   * computer) che toccano pagine diverse non si cancellano a vicenda il lavoro.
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
    // Niente da scrivere: un file riscritto uguale sarebbe comunque da sincronizzare.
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

  /** Il testo per la ricerca cambia spesso: lo si scrive su disco con calma. */
  patchSearch(patch: Record<string, string | null>): void {
    for (const [id, t] of Object.entries(patch)) {
      if (!ID_RE.test(id)) continue
      if (t === null) delete this.search[id]
      else this.search[id] = t
      this.searchDirty.add(id)
    }
    if (this.searchTimer) clearTimeout(this.searchTimer)
    this.searchTimer = setTimeout(() => {
      void this.writeSearch().catch((err) => console.error('Testo per la ricerca non salvato', err))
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

  // --- Sessioni di studio ------------------------------------------------------

  async loadData(name: string): Promise<unknown> {
    if (name !== 'stats') throw new Error(`File di dati sconosciuto: ${name}`)
    return { version: 1, sessions: [...this.sessions.values()] }
  }

  /** Aggiunge una sessione di studio: ogni finestra ha il suo timer, il registro è uno per computer. */
  appendSession(session: StudySession): Promise<void> {
    this.sessions.set(session.id, session)
    this.own.push(session)
    return this.writeJson(this.file(DIRS.stats, this.device, '.json'), { version: 1, sessions: this.own })
  }

  // --- Testo dei PDF ----------------------------------------------------------

  savePdfText(id: string, t: string): Promise<void> {
    return this.writeAtomic(this.file(DIRS.text, id, '.txt'), t)
  }

  async loadPdfTexts(): Promise<Record<string, string>> {
    return Object.fromEntries(await this.readAll(DIRS.text, '.txt', text))
  }

  deletePdfText(id: string): Promise<void> {
    return this.removeFile(this.file(DIRS.text, id, '.txt'))
  }

  // --- File caricati ---------------------------------------------------------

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
   * Importa un file dal disco. Se lo stesso file (nome e dimensione) è già
   * nell'archivio si riusa quello: aprire due volte lo stesso PDF da Esplora
   * risorse non crea doppioni.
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
      // Appena arrivato da un altro computer, prima che scan() lo trovi.
      try {
        meta = json<StoredAsset>(readFileSync(this.file(DIRS.assetsMeta, id, '.json'), 'utf8'))
        this.assets.set(id, meta)
      } catch {
        return null
      }
    }
    return path.join(this.assetsDir, path.basename(meta.file))
  }

  /** Come assetPath, ma aspetta un poco un file che sta ancora arrivando da un altro computer. */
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
