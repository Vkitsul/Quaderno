import { create } from 'zustand'
import type { OpenOptions, PageKind, PageMeta, StudyStatus, SyncMessage, WindowInit } from '@shared/types'
import { roleFolderOf } from '@/lib/study'
import { storage } from '@/lib/storage'
import { newId } from '@/lib/ids'
import {
  canOpenWindows,
  closeWindow,
  focusPageElsewhere,
  openWindow,
  pageReleased,
  reportTabs,
  takePage,
  windowInit
} from '@/lib/windows'
import { flushAll, forgetContent, updateContent } from './content'
import { WELCOME_HTML } from '@/lib/welcome'

/**
 * Albero delle pagine e schede aperte in questa finestra.
 *
 * Ogni scheda ha la sua cronologia (indietro/avanti). Una pagina sta in una
 * sola scheda alla volta, in tutte le finestre: aprirla di nuovo porta alla
 * scheda (o alla finestra) dove è già aperta. Così due finestre non scrivono
 * mai sulla stessa pagina.
 */

export interface PdfJump {
  pageId: string
  page: number
  /** Testo da evidenziare nel PDF (arrivando dalla ricerca rapida). */
  query?: string
  /** Cambia a ogni richiesta, così due salti alla stessa pagina scattano entrambi. */
  nonce: number
}

export interface Tab {
  /** Identificatore stabile della scheda (non cambia navigando). */
  key: string
  /** Pagine visitate in questa scheda (null = Home). */
  history: (string | null)[]
  index: number
}

interface ClosedTab {
  tab: Tab
  position: number
}

interface WorkspaceState {
  ready: boolean
  pages: Record<string, PageMeta>
  /** Identificatore di questa finestra. */
  windowId: number
  tabs: Tab[]
  activeTab: number
  /** Pagina della scheda attiva (null = Home). */
  activeId: string | null
  /** Pagine aperte nelle altre finestre (pagina → finestra). */
  elsewhere: Record<string, number>
  /** Finestre aperte (compresa questa). */
  windows: number[]
  /** Pagine aperte di recente in questa finestra, la più recente per prima. */
  recent: string[]
  searchIndex: Record<string, string>
  pdfJump: PdfJump | null
  /** Pagina appena creata: la barra laterale la mostra già aperta e il titolo prende il fuoco. */
  justCreated: string | null

  init(): Promise<WindowInit>
  createPage(kind: PageKind, parentId?: string | null, patch?: Partial<PageMeta>): PageMeta
  /** Nuova materia con le sue due cartelle, TEORIA ed ESAMI. */
  createSubject(patch: Partial<PageMeta>): PageMeta
  updatePage(id: string, patch: Partial<PageMeta>): void
  /** Cambia il bollino (null lo toglie) e ricorda quando. */
  setStatus(id: string, status: StudyStatus | null): void
  movePage(id: string, parentId: string | null, beforeId?: string | null): void
  trashPage(id: string): void
  restorePage(id: string): void
  purgePage(id: string): Promise<void>
  emptyTrash(): Promise<void>
  setSearchText(id: string, text: string): void

  /** Apre la pagina nella scheda attiva (o va dove è già aperta). */
  openPage(id: string | null, opts?: OpenOptions): void
  /** Apre la pagina in una nuova scheda; `background` la lascia dietro a quella attiva. */
  openInNewTab(id: string | null, opts?: OpenOptions & { background?: boolean }): void
  openInNewWindow(id: string | null): void
  newTab(): void
  closeTab(index?: number): void
  closeOtherTabs(index: number): void
  closeTabsToRight(index: number): void
  activateTab(index: number): void
  /** Scheda successiva (+1) o precedente (-1), ricominciando dall'altro capo. */
  cycleTab(delta: number): void
  moveTab(from: number, to: number): void
  /** Sposta la scheda in una nuova finestra (dove si è lasciata, se c'è il punto). */
  detachTab(index: number, at?: { x: number; y: number }): Promise<void>
  /** Scheda trascinata qui da un'altra finestra. */
  receiveTab(pageId: string | null, position: number): Promise<void>
  reopenClosedTab(): void
  goBack(): void
  goForward(): void
  /** Messaggi dalle altre finestre. */
  applySync(msg: SyncMessage): void
}

// --- Salvataggio (solo le pagine toccate) ---------------------------------------

const dirtyPages = new Set<string>()
const dirtySearch = new Set<string>()
let indexTimer: ReturnType<typeof setTimeout> | null = null
let searchTimer: ReturnType<typeof setTimeout> | null = null

function savePages(): Promise<void> {
  if (!dirtyPages.size) return Promise.resolve()
  const { pages } = useWorkspace.getState()
  const upsert: PageMeta[] = []
  const remove: string[] = []
  for (const id of dirtyPages) {
    if (pages[id]) upsert.push(pages[id])
    else remove.push(id)
  }
  dirtyPages.clear()
  return storage.patchIndex({ upsert, remove })
}

function saveSearch(): Promise<void> {
  if (!dirtySearch.size) return Promise.resolve()
  const { searchIndex } = useWorkspace.getState()
  const patch: Record<string, string | null> = {}
  for (const id of dirtySearch) patch[id] = searchIndex[id] ?? null
  dirtySearch.clear()
  return storage.patchSearch(patch)
}

function touchPages(...ids: string[]): void {
  for (const id of ids) dirtyPages.add(id)
  if (indexTimer) clearTimeout(indexTimer)
  indexTimer = setTimeout(() => {
    indexTimer = null
    void savePages()
  }, 300)
}

function touchSearch(...ids: string[]): void {
  for (const id of ids) dirtySearch.add(id)
  if (searchTimer) clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    searchTimer = null
    void saveSearch()
  }, 2000)
}

export async function flushWorkspace(): Promise<void> {
  if (indexTimer) clearTimeout(indexTimer)
  if (searchTimer) clearTimeout(searchTimer)
  indexTimer = searchTimer = null
  await Promise.all([savePages(), saveSearch()])
}

// --- Albero delle pagine ----------------------------------------------------------

export function childrenOf(pages: Record<string, PageMeta>, parentId: string | null): PageMeta[] {
  return Object.values(pages)
    .filter((p) => p.parentId === parentId && !p.trashedAt)
    .sort((a, b) => a.order - b.order)
}

export function descendantsOf(pages: Record<string, PageMeta>, id: string): string[] {
  const out: string[] = []
  const walk = (pid: string): void => {
    for (const p of Object.values(pages)) {
      if (p.parentId === pid) {
        out.push(p.id)
        walk(p.id)
      }
    }
  }
  walk(id)
  return out
}

/** Vero se la pagina o uno dei suoi antenati è nel cestino. */
export function isInTrash(pages: Record<string, PageMeta>, id: string): boolean {
  let cur: PageMeta | undefined = pages[id]
  while (cur) {
    if (cur.trashedAt) return true
    cur = cur.parentId ? pages[cur.parentId] : undefined
  }
  return false
}

export function ancestorsOf(pages: Record<string, PageMeta>, id: string): PageMeta[] {
  const out: PageMeta[] = []
  let cur = pages[id]?.parentId ? pages[pages[id].parentId!] : undefined
  while (cur) {
    out.unshift(cur)
    cur = cur.parentId ? pages[cur.parentId] : undefined
  }
  return out
}

export const DEFAULT_TITLES: Record<PageKind, string> = {
  note: 'Senza titolo',
  canvas: 'Lavagna senza titolo',
  pdf: 'Documento PDF',
  subject: 'Nuova materia',
  folder: 'Nuova cartella'
}

/** Dentro TEORIA o ESAMI ogni nuova nota, lavagna o PDF nasce con il bollino "Da fare". */
function defaultStatus(pages: Record<string, PageMeta>, kind: PageKind, parentId: string | null): PageMeta['status'] {
  if (kind !== 'note' && kind !== 'pdf' && kind !== 'canvas') return undefined
  return roleFolderOf(pages, parentId) ? 'todo' : undefined
}

// --- Schede -------------------------------------------------------------------------

export const tabPage = (tab: Tab | undefined): string | null => (tab ? (tab.history[tab.index] ?? null) : null)

function makeTab(pageId: string | null): Tab {
  return { key: newId(), history: [pageId], index: 0 }
}

function navigated(tab: Tab, pageId: string | null): Tab {
  const history = [...tab.history.slice(0, tab.index + 1), pageId].slice(-50)
  return { ...tab, history, index: history.length - 1 }
}

/** La pagina c'è ancora e non è nel cestino (la Home va sempre bene). */
function usable(pages: Record<string, PageMeta>, id: string | null): boolean {
  return id === null || (Boolean(pages[id]) && !isInTrash(pages, id))
}

/**
 * Posizione della cronologia della scheda attiva raggiunta andando indietro
 * (-1) o avanti (+1), saltando le pagine eliminate o aperte in un'altra scheda.
 */
export function historyStep(s: Pick<WorkspaceState, 'tabs' | 'activeTab' | 'pages' | 'elsewhere'>, delta: -1 | 1): number | null {
  const tab = s.tabs[s.activeTab]
  if (!tab) return null
  const others = new Set(s.tabs.filter((t) => t !== tab).map(tabPage))
  for (let i = tab.index + delta; i >= 0 && i < tab.history.length; i += delta) {
    const id = tab.history[i]
    if (id === tabPage(tab)) continue
    if (!usable(s.pages, id)) continue
    if (id !== null && (others.has(id) || s.elsewhere[id] !== undefined)) continue
    return i
  }
  return null
}

const closedTabs: ClosedTab[] = []

/** Schede aperte con Ctrl+clic di seguito dalla stessa scheda: si mettono in fila, come nel browser. */
let openerRun: { key: string; count: number } | null = null

let lastPageTimer: ReturnType<typeof setTimeout> | null = null

function rememberLastPage(id: string | null): void {
  if (!id) return
  if (lastPageTimer) clearTimeout(lastPageTimer)
  lastPageTimer = setTimeout(() => {
    try {
      localStorage.setItem('quaderno:last-page', id)
    } catch {
      // Preferenza non essenziale.
    }
  }, 300)
}

export const useWorkspace = create<WorkspaceState>((set, get) => {
  /** Unico punto in cui cambiano le schede: tiene allineati pagina attiva e recenti. */
  function commit(tabs: Tab[], activeTab: number, extra: Partial<WorkspaceState> = {}): void {
    const active = Math.min(Math.max(0, activeTab), tabs.length - 1)
    const activeId = tabPage(tabs[active])
    const prev = get()
    const recent =
      activeId && activeId !== prev.activeId ? [activeId, ...prev.recent.filter((r) => r !== activeId)].slice(0, 30) : prev.recent
    if (prev.tabs[prev.activeTab]?.key !== tabs[active]?.key) {
      openerRun = null
      // Le modifiche ancora nell'editor si consegnano mentre la scheda è visibile (vedi usePageContent).
      void flushAll()
    }
    set({ tabs, activeTab: active, activeId, recent, ...extra })
    rememberLastPage(activeId)
  }

  /** Mostra la pagina nella scheda attiva, aggiungendola alla sua cronologia. */
  function navigate(id: string | null): void {
    const { tabs, activeTab } = get()
    const tab = tabs[activeTab]
    if (!tab || tabPage(tab) === id) return
    const next = [...tabs]
    next[activeTab] = navigated(tab, id)
    commit(next, activeTab)
  }

  function insertTab(tab: Tab, position: number, activate: boolean): void {
    const { tabs, activeTab } = get()
    const pos = Math.min(Math.max(0, position), tabs.length)
    const next = [...tabs.slice(0, pos), tab, ...tabs.slice(pos)]
    const active = activate ? pos : activeTab >= pos ? activeTab + 1 : activeTab
    commit(next, active)
  }

  function removeTab(index: number, remember: boolean): void {
    const { tabs, activeTab } = get()
    const tab = tabs[index]
    if (!tab) return
    if (remember && tabPage(tab) !== null) {
      closedTabs.push({ tab, position: index })
      if (closedTabs.length > 25) closedTabs.shift()
    }
    if (tabs.length === 1) {
      commit([makeTab(null)], 0)
      return
    }
    const next = tabs.filter((_, i) => i !== index)
    // Chiudendo la scheda attiva si passa a quella alla sua destra (o a sinistra, se era l'ultima).
    const active = index < activeTab ? activeTab - 1 : index === activeTab ? Math.min(index, next.length - 1) : activeTab
    commit(next, active)
  }

  /** Dove una pagina è già aperta: scheda di questa finestra, altra finestra o da nessuna parte. */
  function locate(id: string): { tab: number } | { window: number } | null {
    const tab = get().tabs.findIndex((t) => tabPage(t) === id)
    if (tab >= 0) return { tab }
    const win = get().elsewhere[id]
    return win !== undefined ? { window: win } : null
  }

  function jump(id: string | null, opts?: OpenOptions): void {
    if (id && opts?.pdfPage) set({ pdfJump: { pageId: id, page: opts.pdfPage, query: opts.query, nonce: Date.now() } })
  }

  /** Schede su pagine eliminate o finite nel cestino: si risale alla prima cartella valida, o alla Home. */
  function sanitizeTabs(): void {
    const { tabs, pages, elsewhere, activeTab } = get()
    if (tabs.every((t) => usable(pages, tabPage(t)))) return
    const used = new Set(tabs.map(tabPage).filter((id) => usable(pages, id)))
    const next = tabs.map((t) => {
      const id = tabPage(t)
      if (usable(pages, id)) return t
      let parent = id ? (pages[id]?.parentId ?? null) : null
      while (parent && !usable(pages, parent)) parent = pages[parent]?.parentId ?? null
      if (parent && (used.has(parent) || elsewhere[parent] !== undefined)) parent = null
      if (parent) used.add(parent)
      return navigated(t, parent)
    })
    commit(next, activeTab)
  }

  return {
    ready: false,
    pages: {},
    windowId: 0,
    tabs: [makeTab(null)],
    activeTab: 0,
    activeId: null,
    elsewhere: {},
    windows: [],
    recent: [],
    searchIndex: {},
    pdfJump: null,
    justCreated: null,

    async init() {
      const [list, searchIndex, info] = await Promise.all([storage.loadIndex(), storage.loadSearch(), windowInit()])
      const pages: Record<string, PageMeta> = list ? Object.fromEntries(list.map((p) => [p.id, p])) : {}
      set({ pages, searchIndex, windowId: info.id, elsewhere: info.owners, windows: info.windows })

      let tabs: Tab[] = []
      let active = 0
      if (!list) {
        // Primo avvio: una pagina di benvenuto che mostra cosa si può fare.
        const welcome = get().createPage('note', null, { title: 'Benvenuto in Quaderno', icon: '👋' })
        updateContent(welcome.id, { html: WELCOME_HTML }, true)
        tabs = [makeTab(welcome.id)]
      } else if (info.tabs) {
        const seen = new Set<string>()
        info.tabs.tabs.forEach((id, i) => {
          if (id !== null && (!usable(get().pages, id) || seen.has(id) || info.owners[id] !== undefined)) return
          if (id) seen.add(id)
          if (i === info.tabs!.active) active = tabs.length
          tabs.push(makeTab(id))
        })
      } else {
        let last: string | null = null
        try {
          last = localStorage.getItem('quaderno:last-page')
        } catch {
          last = null
        }
        const first = last && usable(pages, last) ? last : (childrenOf(pages, null)[0]?.id ?? null)
        tabs = [makeTab(first)]
      }
      if (!tabs.length) tabs = [makeTab(null)]
      commit(tabs, active, { ready: true, justCreated: null })

      // Il processo main sa sempre quali schede ha questa finestra (sessione e pagine "occupate").
      const report = (): void => {
        const s = get()
        reportTabs({ tabs: s.tabs.map(tabPage), active: s.activeTab })
      }
      report()
      useWorkspace.subscribe((s, prev) => {
        if (s.tabs !== prev.tabs || s.activeTab !== prev.activeTab) report()
      })
      return info
    },

    createPage(kind, parentId = null, patch = {}) {
      const siblings = childrenOf(get().pages, parentId)
      const now = Date.now()
      const status = defaultStatus(get().pages, kind, parentId)
      const page: PageMeta = {
        id: newId(),
        title: '',
        icon: null,
        kind,
        parentId,
        order: (siblings.at(-1)?.order ?? 0) + 1,
        createdAt: now,
        updatedAt: now,
        ...(status ? { status, statusAt: now } : {}),
        ...patch
      }
      set((s) => ({ pages: { ...s.pages, [page.id]: page }, justCreated: page.id }))
      touchPages(page.id)
      // Il testo dei PDF nuovi si estrae in sottofondo per la ricerca.
      if (page.kind === 'pdf' && page.assetId) {
        const assetId = page.assetId
        void import('@/lib/pdfIndex').then((m) => m.queuePdfIndex(page.id, assetId))
      }
      return page
    },

    createSubject(patch) {
      const roots = childrenOf(get().pages, null)
      // Le materie vanno in cima, prima delle altre pagine.
      const firstOrder = roots[0]?.order ?? 1
      const subject = get().createPage('subject', null, { examMinutes: 120, ...patch, order: firstOrder - 1 })
      get().createPage('folder', subject.id, { title: 'Teoria', folderRole: 'theory', icon: '📘' })
      get().createPage('folder', subject.id, { title: 'Esami', folderRole: 'exams', icon: '📝' })
      set({ justCreated: null })
      return subject
    },

    setStatus(id, status) {
      get().updatePage(id, { status, statusAt: status ? Date.now() : null })
    },

    updatePage(id, patch) {
      const cur = get().pages[id]
      if (!cur) return
      set((s) => ({ pages: { ...s.pages, [id]: { ...cur, ...patch, updatedAt: Date.now() } } }))
      touchPages(id)
    },

    movePage(id, parentId, beforeId = null) {
      const { pages } = get()
      const page = pages[id]
      if (!page) return
      // Una pagina non può finire dentro sé stessa o un suo discendente.
      if (parentId && (parentId === id || descendantsOf(pages, id).includes(parentId))) return
      const siblings = childrenOf(pages, parentId).filter((p) => p.id !== id)
      let order: number
      const idx = beforeId ? siblings.findIndex((p) => p.id === beforeId) : -1
      if (idx === -1) {
        order = (siblings.at(-1)?.order ?? 0) + 1
      } else {
        const prev = siblings[idx - 1]?.order ?? siblings[idx].order - 2
        order = (prev + siblings[idx].order) / 2
      }
      // Entrando in TEORIA o ESAMI una pagina senza bollino diventa "Da fare".
      const status = page.status ?? defaultStatus(pages, page.kind, parentId)
      const tracked = status && !page.status ? { status, statusAt: Date.now() } : {}
      set((s) => ({ pages: { ...s.pages, [id]: { ...page, parentId, order, ...tracked } } }))
      touchPages(id)
    },

    trashPage(id) {
      if (!get().pages[id]) return
      set((s) => ({ pages: { ...s.pages, [id]: { ...s.pages[id], trashedAt: Date.now() } } }))
      touchPages(id)
      sanitizeTabs()
    },

    restorePage(id) {
      const { pages } = get()
      const page = pages[id]
      if (!page) return
      const parentGone = page.parentId && (!pages[page.parentId] || isInTrash(pages, page.parentId))
      set((s) => ({
        pages: {
          ...s.pages,
          [id]: { ...page, trashedAt: null, parentId: parentGone ? null : page.parentId }
        }
      }))
      touchPages(id)
    },

    async purgePage(id) {
      const { pages, searchIndex } = get()
      const ids = [id, ...descendantsOf(pages, id)]
      const nextPages = { ...pages }
      const nextSearch = { ...searchIndex }
      const assets: string[] = []
      for (const pid of ids) {
        const p = nextPages[pid]
        if (p?.kind === 'pdf' && p.assetId) {
          assets.push(p.assetId)
          void import('@/lib/pdfIndex').then((m) => m.forgetPdfText(pid))
        }
        delete nextPages[pid]
        delete nextSearch[pid]
        forgetContent(pid)
      }
      set({ pages: nextPages, searchIndex: nextSearch })
      touchPages(...ids)
      touchSearch(...ids)
      sanitizeTabs()
      await Promise.all(ids.map((pid) => storage.deleteContent(pid)))
      // Il file del PDF si elimina solo se nessun'altra pagina lo usa.
      const stillUsed = new Set(Object.values(nextPages).map((p) => p.assetId))
      await Promise.all(assets.filter((a) => !stillUsed.has(a)).map((a) => storage.deleteAsset(a)))
    },

    async emptyTrash() {
      const trashed = Object.values(get().pages).filter((p) => p.trashedAt)
      for (const p of trashed) {
        if (get().pages[p.id]) await get().purgePage(p.id)
      }
    },

    setSearchText(id, text) {
      const trimmed = text.slice(0, 20000)
      if (get().searchIndex[id] === trimmed) return
      set((s) => ({ searchIndex: { ...s.searchIndex, [id]: trimmed } }))
      touchSearch(id)
    },

    // --- Navigazione e schede ------------------------------------------------------

    openPage(id, opts) {
      if (id === get().activeId) {
        jump(id, opts)
        return
      }
      const where = id ? locate(id) : null
      if (where && 'tab' in where) {
        jump(id, opts)
        get().activateTab(where.tab)
        return
      }
      if (id && where && 'window' in where) {
        void focusPageElsewhere(id, opts).then((ok) => {
          if (ok) return
          jump(id, opts)
          navigate(id)
        })
        return
      }
      jump(id, opts)
      navigate(id)
    },

    openInNewTab(id, opts = {}) {
      if (id) {
        const where = locate(id)
        if (where) {
          if (!opts.background || 'window' in where) get().openPage(id, opts)
          return
        }
      }
      jump(id, opts)
      const { tabs, activeTab } = get()
      const opener = tabs[activeTab]
      if (opts.background) {
        // Più schede aperte di seguito restano nell'ordine dei clic.
        const run = openerRun?.key === opener?.key ? openerRun.count : 0
        insertTab(makeTab(id), activeTab + 1 + run, false)
        openerRun = { key: opener?.key ?? '', count: run + 1 }
      } else {
        insertTab(makeTab(id), activeTab + 1, true)
      }
    },

    openInNewWindow(id) {
      if (!canOpenWindows) {
        get().openInNewTab(id)
        return
      }
      if (id) {
        const where = locate(id)
        if (where && 'tab' in where) {
          void get().detachTab(where.tab)
          return
        }
        if (where) {
          void focusPageElsewhere(id)
          return
        }
      }
      void openWindow({ tabs: [id], active: 0 })
    },

    newTab() {
      insertTab(makeTab(null), get().tabs.length, true)
    },

    closeTab(index = get().activeTab) {
      const { tabs, windows } = get()
      if (!tabs[index]) return
      // Prima di chiudere, le ultime modifiche vanno su disco (un'altra finestra potrebbe aprirla subito).
      void flushAll()
      if (tabs.length === 1 && canOpenWindows && windows.length > 1) {
        removeTab(index, true)
        void closeWindow()
        return
      }
      removeTab(index, true)
    },

    closeOtherTabs(index) {
      const { tabs } = get()
      const keep = tabs[index]
      if (!keep) return
      void flushAll()
      tabs.forEach((t, i) => {
        if (i !== index && tabPage(t) !== null) closedTabs.push({ tab: t, position: i })
      })
      commit([keep], 0)
    },

    closeTabsToRight(index) {
      const { tabs, activeTab } = get()
      if (index >= tabs.length - 1) return
      void flushAll()
      tabs.slice(index + 1).forEach((t, i) => {
        if (tabPage(t) !== null) closedTabs.push({ tab: t, position: index + 1 + i })
      })
      commit(tabs.slice(0, index + 1), Math.min(activeTab, index))
    },

    activateTab(index) {
      const { tabs, activeTab } = get()
      if (index === activeTab || !tabs[index]) return
      commit(tabs, index)
    },

    cycleTab(delta) {
      const { tabs, activeTab } = get()
      if (tabs.length < 2) return
      get().activateTab((activeTab + delta + tabs.length) % tabs.length)
    },

    moveTab(from, to) {
      const { tabs, activeTab } = get()
      if (from === to || !tabs[from]) return
      const activeKey = tabs[activeTab]?.key
      const next = [...tabs]
      const [tab] = next.splice(from, 1)
      next.splice(Math.min(Math.max(0, to), next.length), 0, tab)
      commit(
        next,
        next.findIndex((t) => t.key === activeKey)
      )
    },

    async detachTab(index, at) {
      const tab = get().tabs[index]
      if (!tab || !canOpenWindows) return
      const pageId = tabPage(tab)
      await flushAll()
      // Prima la si toglie da qui, poi la nuova finestra la apre: la pagina non è mai in due posti.
      removeTab(get().tabs.indexOf(tab), false)
      await openWindow({ tabs: [pageId], active: 0, ...(at ? { x: at.x, y: at.y } : {}) })
    },

    async receiveTab(pageId, position) {
      if (pageId) {
        const local = get().tabs.findIndex((t) => tabPage(t) === pageId)
        if (local >= 0) {
          get().activateTab(local)
          return
        }
        await takePage(pageId)
      }
      insertTab(makeTab(pageId), position, true)
    },

    reopenClosedTab() {
      while (closedTabs.length) {
        const { tab, position } = closedTabs.pop()!
        const id = tabPage(tab)
        if (!usable(get().pages, id)) continue
        if (id && locate(id)) {
          get().openPage(id)
          return
        }
        insertTab({ ...tab, key: newId() }, position, true)
        return
      }
    },

    goBack() {
      const i = historyStep(get(), -1)
      if (i === null) return
      const { tabs, activeTab } = get()
      const next = [...tabs]
      next[activeTab] = { ...tabs[activeTab], index: i }
      commit(next, activeTab)
    },

    goForward() {
      const i = historyStep(get(), 1)
      if (i === null) return
      const { tabs, activeTab } = get()
      const next = [...tabs]
      next[activeTab] = { ...tabs[activeTab], index: i }
      commit(next, activeTab)
    },

    applySync(msg) {
      switch (msg.type) {
        case 'index': {
          // Le pagine modificate qui e non ancora salvate restano come sono: il nostro salvataggio arriva fra poco.
          const pages = { ...get().pages }
          for (const p of msg.patch.upsert) if (!dirtyPages.has(p.id)) pages[p.id] = p
          for (const id of msg.patch.remove) {
            if (dirtyPages.has(id)) continue
            delete pages[id]
            forgetContent(id)
          }
          set({ pages })
          sanitizeTabs()
          break
        }
        case 'search': {
          const searchIndex = { ...get().searchIndex }
          for (const [id, text] of Object.entries(msg.patch)) {
            if (dirtySearch.has(id)) continue
            if (text === null) delete searchIndex[id]
            else searchIndex[id] = text
          }
          set({ searchIndex })
          break
        }
        case 'owners': {
          const mine = get().windowId
          const elsewhere: Record<string, number> = {}
          for (const [page, win] of Object.entries(msg.owners)) if (win !== mine) elsewhere[page] = win
          set({ elsewhere, windows: msg.windows })
          break
        }
        case 'activate': {
          const local = get().tabs.findIndex((t) => tabPage(t) === msg.pageId)
          if (local >= 0) {
            jump(msg.pageId, msg.opts)
            get().activateTab(local)
          } else {
            get().openInNewTab(msg.pageId, msg.opts)
          }
          break
        }
        case 'release': {
          const { pageId, requestId } = msg
          void flushAll().then(() => {
            const index = get().tabs.findIndex((t) => tabPage(t) === pageId)
            const lastTab = get().tabs.length === 1
            if (index >= 0) removeTab(index, false)
            pageReleased(requestId)
            // Trascinata via l'unica scheda, la finestra vuota non serve più.
            if (index >= 0 && lastTab && get().windows.length > 1) void closeWindow()
          })
          break
        }
        default:
          break
      }
    }
  }
})

export function pageTitle(page: PageMeta | undefined): string {
  if (!page) return 'Pagina eliminata'
  return page.title.trim() || DEFAULT_TITLES[page.kind]
}
