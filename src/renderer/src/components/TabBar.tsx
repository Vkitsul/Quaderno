import { useRef, useState, type DragEvent as ReactDragEvent } from 'react'
import { AppWindow, House, Plus, RotateCcw, X } from 'lucide-react'
import { pageTitle, tabPage, useWorkspace, type Tab } from '@/store/workspace'
import { canOpenWindows } from '@/lib/windows'
import { kbd } from '@/lib/platform'
import { Menu, type Anchor } from './Popover'
import { PageIcon } from './PageIcon'

/**
 * Fila delle schede, in cima alla finestra (è anche la barra del titolo: la si
 * trascina per spostare la finestra).
 *
 * Le schede si riordinano trascinandole; trascinate fuori dalla finestra ne
 * aprono una nuova, lasciate su un'altra finestra di Quaderno passano lì.
 */

/** Tipo dei dati di una scheda trascinata (anche fra finestre diverse). */
export const TAB_MIME = 'application/x-quaderno-tab'
/** Pagina trascinata dalla barra laterale (vedi Sidebar). */
export const PAGE_MIME = 'application/x-quaderno-page'

export interface TabDragData {
  pageId: string | null
  window: number
  key: string
}

/** Trascinamento di una scheda partito da questa finestra. */
export const tabDrag: {
  current: { key: string; pageId: string | null; handledHere: boolean; last: { x: number; y: number } | null } | null
} = { current: null }

function readDrag(e: ReactDragEvent | DragEvent): TabDragData | null {
  try {
    const raw = e.dataTransfer?.getData(TAB_MIME)
    return raw ? (JSON.parse(raw) as TabDragData) : null
  } catch {
    return null
  }
}

export function TabBar() {
  const tabs = useWorkspace((s) => s.tabs)
  const activeTab = useWorkspace((s) => s.activeTab)
  const [menu, setMenu] = useState<{ anchor: Anchor; index: number } | null>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  /** Posizione d'inserimento sotto il puntatore (fra due schede). */
  const indexAt = (clientX: number): number => {
    const els = listRef.current?.querySelectorAll<HTMLElement>('.tab') ?? []
    for (let i = 0; i < els.length; i++) {
      const r = els[i].getBoundingClientRect()
      if (clientX < r.left + r.width / 2) return i
    }
    return els.length
  }

  const accepts = (e: ReactDragEvent): boolean => {
    const types = Array.from(e.dataTransfer.types)
    return types.includes(TAB_MIME) || types.includes(PAGE_MIME)
  }

  const onDragOver = (e: ReactDragEvent): void => {
    if (!accepts(e)) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    const at = indexAt(e.clientX)
    if (at !== dropAt) setDropAt(at)
  }

  const onDrop = (e: ReactDragEvent): void => {
    if (!accepts(e)) return
    e.preventDefault()
    e.stopPropagation()
    setDropAt(null)
    const ws = useWorkspace.getState()
    const pos = indexAt(e.clientX)
    const data = readDrag(e)
    if (data) {
      if (data.window === ws.windowId) {
        if (tabDrag.current) tabDrag.current.handledHere = true
        const from = ws.tabs.findIndex((t) => t.key === data.key)
        if (from >= 0) ws.moveTab(from, from < pos ? pos - 1 : pos)
      } else {
        void ws.receiveTab(data.pageId, pos)
      }
      return
    }
    // Una pagina trascinata dalla barra laterale si apre in una nuova scheda in quel punto.
    const pageId = e.dataTransfer.getData(PAGE_MIME)
    if (pageId && ws.pages[pageId]) {
      const local = ws.tabs.findIndex((t) => tabPage(t) === pageId)
      if (local >= 0 || ws.elsewhere[pageId] !== undefined) ws.openPage(pageId)
      else void ws.receiveTab(pageId, pos)
    }
  }

  const menuItems = (index: number) => {
    const ws = useWorkspace.getState()
    const count = ws.tabs.length
    return [
      { label: 'Nuova scheda', icon: Plus, hint: kbd('Ctrl+T'), onClick: () => ws.newTab() },
      ...(canOpenWindows
        ? [
            {
              label: 'Sposta in una nuova finestra',
              icon: AppWindow,
              onClick: () => void ws.detachTab(index)
            }
          ]
        : []),
      { separator: true },
      { label: 'Chiudi scheda', icon: X, hint: kbd('Ctrl+W'), onClick: () => ws.closeTab(index) },
      { label: 'Chiudi le altre schede', disabled: count < 2, onClick: () => ws.closeOtherTabs(index) },
      { label: 'Chiudi le schede a destra', disabled: index >= count - 1, onClick: () => ws.closeTabsToRight(index) },
      { separator: true },
      { label: 'Riapri la scheda chiusa', icon: RotateCcw, hint: kbd('Ctrl+Maiusc+T'), onClick: () => ws.reopenClosedTab() }
    ]
  }

  return (
    <div className="tabbar">
      <div
        ref={listRef}
        className="tab-list"
        role="tablist"
        onDragOver={onDragOver}
        onDragLeave={(e) => {
          if (!listRef.current?.contains(e.relatedTarget as Node | null)) setDropAt(null)
        }}
        onDrop={onDrop}
      >
        {tabs.map((tab, i) => (
          <TabItem
            key={tab.key}
            tab={tab}
            index={i}
            active={i === activeTab}
            dropBefore={dropAt === i}
            dropAfter={dropAt === tabs.length && i === tabs.length - 1}
            onMenu={(anchor) => setMenu({ anchor, index: i })}
          />
        ))}
        <button
          className="tab-new"
          title={kbd('Nuova scheda (Ctrl+T)')}
          onClick={() => useWorkspace.getState().newTab()}
        >
          <Plus size={16} />
        </button>
      </div>
      {menu && <Menu anchor={menu.anchor} onClose={() => setMenu(null)} items={menuItems(menu.index)} />}
    </div>
  )
}

interface TabItemProps {
  tab: Tab
  index: number
  active: boolean
  dropBefore: boolean
  dropAfter: boolean
  onMenu(anchor: Anchor): void
}

function TabItem({ tab, index, active, dropBefore, dropAfter, onMenu }: TabItemProps) {
  const pageId = tabPage(tab)
  const page = useWorkspace((s) => (pageId ? s.pages[pageId] : undefined))
  const title = pageId ? pageTitle(page) : 'Home'

  return (
    <div
      role="tab"
      aria-selected={active}
      className={['tab', active ? 'is-active' : '', dropBefore ? 'drop-before' : '', dropAfter ? 'drop-after' : '']
        .filter(Boolean)
        .join(' ')}
      title={title}
      draggable
      onMouseDown={(e) => {
        // Come nel browser la scheda si attiva alla pressione; la rotellina non fa scorrere.
        if (e.button === 0) useWorkspace.getState().activateTab(index)
        if (e.button === 1) e.preventDefault()
      }}
      onAuxClick={(e) => {
        if (e.button !== 1) return
        e.preventDefault()
        useWorkspace.getState().closeTab(index)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        onMenu({ x: e.clientX, y: e.clientY })
      }}
      onDragStart={(e) => {
        const ws = useWorkspace.getState()
        const data: TabDragData = { pageId, window: ws.windowId, key: tab.key }
        e.dataTransfer.setData(TAB_MIME, JSON.stringify(data))
        e.dataTransfer.effectAllowed = 'move'
        tabDrag.current = { key: tab.key, pageId, handledHere: false, last: null }
      }}
      onDrag={(e) => {
        if (tabDrag.current && (e.screenX || e.screenY)) tabDrag.current.last = { x: e.screenX, y: e.screenY }
      }}
      onDragEnd={(e) => {
        const drag = tabDrag.current
        tabDrag.current = null
        if (!drag) return
        const ws = useWorkspace.getState()
        const index = ws.tabs.findIndex((t) => t.key === drag.key)
        if (index < 0) return
        if (e.dataTransfer.dropEffect !== 'none') {
          // Presa da un'altra finestra: le pagine passano con una consegna (vedi receiveTab),
          // una scheda Home invece si chiude qui e basta.
          if (!drag.handledHere && drag.pageId === null) ws.closeTab(index)
          return
        }
        const pt = e.screenX || e.screenY ? { x: e.screenX, y: e.screenY } : drag.last
        if (!canOpenWindows || !pt || ws.tabs.length < 2) return
        const outside =
          pt.x < window.screenX ||
          pt.x > window.screenX + window.outerWidth ||
          pt.y < window.screenY ||
          pt.y > window.screenY + window.outerHeight
        // Lasciata fuori dalla finestra: diventa una finestra nuova, proprio lì.
        if (outside) void ws.detachTab(index, pt)
      }}
    >
      <span className="tab-icon">{page ? <PageIcon page={page} size={14} /> : <House size={14} />}</span>
      <span className="tab-title">{title}</span>
      <button
        className="tab-close"
        title={kbd('Chiudi scheda (Ctrl+W)')}
        draggable={false}
        onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          useWorkspace.getState().closeTab(index)
        }}
      >
        <X size={13} />
      </button>
    </div>
  )
}

/**
 * Schede lasciate sul contenuto della finestra (non sulla fila delle schede)
 * arrivando da un'altra finestra: si aprono qui, in fondo.
 */
export function installTabDropTarget(): () => void {
  const fromOtherWindow = (e: DragEvent): boolean => {
    if (tabDrag.current) return false
    if (!Array.from(e.dataTransfer?.types ?? []).includes(TAB_MIME)) return false
    return !(e.target instanceof Element && e.target.closest('.tabbar'))
  }
  const onOver = (e: DragEvent): void => {
    if (!fromOtherWindow(e)) return
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
  }
  const onDrop = (e: DragEvent): void => {
    if (!fromOtherWindow(e)) return
    e.preventDefault()
    e.stopPropagation()
    const data = readDrag(e)
    const ws = useWorkspace.getState()
    if (data && data.window !== ws.windowId) void ws.receiveTab(data.pageId, ws.tabs.length)
  }
  window.addEventListener('dragenter', onOver, true)
  window.addEventListener('dragover', onOver, true)
  window.addEventListener('drop', onDrop, true)
  return () => {
    window.removeEventListener('dragenter', onOver, true)
    window.removeEventListener('dragover', onOver, true)
    window.removeEventListener('drop', onDrop, true)
  }
}
