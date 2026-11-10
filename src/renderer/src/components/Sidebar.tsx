import { useEffect, useRef, useState } from 'react'
import { PAGE_MIME } from './TabBar'
import { openFromClick } from '@/lib/pageLinks'
import { useShallow } from 'zustand/react/shallow'
import {
  ChevronRight,
  ChevronsLeft,
  Download,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  Trash2,
  BookOpen,
  House,
  GraduationCap
} from 'lucide-react'
import { countdownLevel, daysUntil, isTrackable, progressOf } from '@/lib/study'
import { StatusDot } from './Status'
import type { PageMeta } from '@shared/types'
import { ancestorsOf, childrenOf, pageTitle, useWorkspace } from '@/store/workspace'
import { useSettings } from '@/store/settings'
import { useUi } from '@/store/ui'
import { useExpanded } from '@/store/expanded'
import { newChildItems, pageMenuItems } from '@/lib/pageMenu'
import { importPdfs } from '@/lib/actions'
import { isPdf } from '@/lib/files'
import { Menu, type Anchor } from './Popover'
import { EmojiPicker } from './EmojiPicker'
import { PageIcon } from './PageIcon'
import { kbd } from '@/lib/platform'

type Zone = 'before' | 'inside' | 'after'

let draggedId: string | null = null

export function Sidebar() {
  const width = useSettings((s) => s.sidebarWidth)
  const roots = useWorkspace(useShallow((s) => childrenOf(s.pages, null).filter((p) => p.kind !== 'subject')))
  const subjects = useWorkspace(useShallow((s) => childrenOf(s.pages, null).filter((p) => p.kind === 'subject')))
  const atHome = useWorkspace((s) => s.activeId === null)
  const favorites = useWorkspace(
    useShallow((s) =>
      Object.values(s.pages)
        .filter((p) => p.favorite && !p.trashedAt)
        .sort((a, b) => a.title.localeCompare(b.title))
    )
  )
  const trashCount = useWorkspace((s) => Object.values(s.pages).filter((p) => p.trashedAt).length)
  const justCreated = useWorkspace((s) => s.justCreated)
  const activeId = useWorkspace((s) => s.activeId)
  const [newMenu, setNewMenu] = useState<Anchor | null>(null)
  const [rootOver, setRootOver] = useState(false)

  // Una pagina appena creata o aperta da un link: i suoi antenati si aprono nell'albero.
  useEffect(() => {
    const id = justCreated ?? activeId
    if (!id) return
    const pages = useWorkspace.getState().pages
    const ids = ancestorsOf(pages, id).map((p) => p.id)
    if (ids.length) useExpanded.getState().expand(ids)
  }, [justCreated, activeId])

  const startResize = (e: React.PointerEvent): void => {
    e.preventDefault()
    const startX = e.clientX
    const startW = width
    const move = (ev: PointerEvent): void => {
      useSettings.getState().set({ sidebarWidth: Math.max(200, Math.min(480, startW + ev.clientX - startX)) })
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      document.body.classList.remove('is-resizing-x')
    }
    document.body.classList.add('is-resizing-x')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  return (
    <aside className="app-sidebar" style={{ width }}>
      <div className="sidebar-head">
        <div className="sidebar-brand">
          <span className="brand-mark">
            <BookOpen size={15} strokeWidth={2.2} />
          </span>
          Quaderno
        </div>
        <button
          className="icon-btn"
          title={kbd('Chiudi la barra laterale (Ctrl+\\)')}
          onClick={() => useSettings.getState().set({ sidebarOpen: false })}
        >
          <ChevronsLeft size={17} />
        </button>
      </div>

      <div className="sidebar-actions">
        <button className={`side-action ${atHome ? 'is-active' : ''}`} onClick={() => useWorkspace.getState().openPage(null)}>
          <House size={16} /> Home
        </button>
        <button className="side-action" onClick={() => useUi.getState().set({ searchOpen: true })}>
          <Search size={16} /> Cerca <kbd>{kbd('Ctrl K')}</kbd>
        </button>
        <button className="side-action" onClick={() => useUi.getState().set({ importOpen: true })}>
          <Download size={16} /> Importa
        </button>
        <button className="side-action" onClick={() => useUi.getState().set({ settingsOpen: true })}>
          <Settings size={16} /> Impostazioni
        </button>
      </div>

      <div className="sidebar-scroll">
        {favorites.length > 0 && (
          <section className="side-section">
            <div className="side-section-title">Preferiti</div>
            {favorites.map((p) => (
              <TreeRow key={`fav-${p.id}`} page={p} depth={0} flat />
            ))}
          </section>
        )}

        <section className="side-section">
          <div className="side-section-title">
            Materie
            <button
              className="icon-btn small"
              title="Nuova materia"
              onClick={() => useUi.getState().set({ newSubjectOpen: true })}
            >
              <Plus size={15} />
            </button>
          </div>
          {subjects.map((p) => (
            <TreeRow key={p.id} page={p} depth={0} />
          ))}
          {subjects.length === 0 && (
            <button className="side-empty side-empty-btn" onClick={() => useUi.getState().set({ newSubjectOpen: true })}>
              <GraduationCap size={15} /> Crea la tua prima materia
            </button>
          )}
        </section>

        <section className="side-section">
          <div className="side-section-title">
            Pagine
            <button
              className="icon-btn small"
              title="Nuova pagina"
              onClick={(e) => setNewMenu(e.currentTarget.getBoundingClientRect())}
            >
              <Plus size={15} />
            </button>
          </div>
          {roots.map((p) => (
            <TreeRow key={p.id} page={p} depth={0} />
          ))}
          {roots.length === 0 && <div className="side-empty">Nessuna pagina. Creane una qui sotto.</div>}
          <div
            className={`root-drop ${rootOver ? 'is-over' : ''}`}
            onDragOver={(e) => {
              if (!draggedId && !Array.from(e.dataTransfer.types).includes('Files')) return
              e.preventDefault()
              setRootOver(true)
            }}
            onDragLeave={() => setRootOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setRootOver(false)
              if (draggedId) {
                useWorkspace.getState().movePage(draggedId, null, null)
                draggedId = null
                return
              }
              const files = Array.from(e.dataTransfer.files).filter(isPdf)
              if (files.length) void importPdfs(files, null)
            }}
          />
        </section>
      </div>

      <div className="sidebar-foot">
        <button className="side-action" onClick={(e) => setNewMenu(e.currentTarget.getBoundingClientRect())}>
          <Plus size={16} /> Nuova pagina
        </button>
        <button className="side-action" onClick={() => useUi.getState().set({ trashOpen: true })}>
          <Trash2 size={16} /> Cestino {trashCount > 0 && <span className="badge">{trashCount}</span>}
        </button>
      </div>

      <div className="sidebar-resizer" onPointerDown={startResize} />

      {newMenu && <Menu anchor={newMenu} onClose={() => setNewMenu(null)} items={newChildItems(null)} />}
    </aside>
  )
}

/**
 * Informazioni discrete a destra del titolo: il pallino del bollino per le
 * pagine, "fatti/totale" per cartelle e materie, i giorni all'esame.
 */
function TreeMeta({ page }: { page: PageMeta }) {
  const counts = useWorkspace(
    useShallow((s) => {
      if (page.kind !== 'folder' && page.kind !== 'subject') return null
      const p = progressOf(s.pages, page.id)
      return p.total ? [p.done, p.total] : null
    })
  )
  if (isTrackable(page)) return <StatusDot status={page.status} />
  const days = page.kind === 'subject' ? daysUntil(page.examDate) : null
  return (
    <span className="tree-meta">
      {days !== null && days >= 0 && (
        <span className={`tree-days is-${countdownLevel(page.examDate)}`} title="Giorni all'esame">
          {days === 0 ? 'oggi' : `${days} g`}
        </span>
      )}
      {counts && (
        <span className="tree-count" title={`${counts[0]} fatti su ${counts[1]}`}>
          {counts[0]}/{counts[1]}
        </span>
      )}
    </span>
  )
}

function TreeRow({ page, depth, flat = false }: { page: PageMeta; depth: number; flat?: boolean }) {
  const kids = useWorkspace(useShallow((s) => (flat ? [] : childrenOf(s.pages, page.id))))
  const active = useWorkspace((s) => s.activeId === page.id)
  const isOpen = useExpanded((s) => s.open.has(page.id))
  const [menu, setMenu] = useState<Anchor | null>(null)
  const [addMenu, setAddMenu] = useState<Anchor | null>(null)
  const [emoji, setEmoji] = useState<Anchor | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [zone, setZone] = useState<Zone | null>(null)
  const rowRef = useRef<HTMLDivElement>(null)

  const onDragOver = (e: React.DragEvent): void => {
    if (flat) return
    const internal = draggedId !== null
    const files = Array.from(e.dataTransfer.types).includes('Files')
    if (!internal && !files) return
    if (internal && draggedId === page.id) return
    e.preventDefault()
    e.stopPropagation()
    const r = e.currentTarget.getBoundingClientRect()
    const y = (e.clientY - r.top) / r.height
    const z: Zone = files ? 'inside' : y < 0.28 ? 'before' : y > 0.72 ? 'after' : 'inside'
    setZone(z)
  }

  const onDrop = (e: React.DragEvent): void => {
    if (flat) return
    e.preventDefault()
    e.stopPropagation()
    const z = zone
    setZone(null)
    const ws = useWorkspace.getState()
    if (draggedId) {
      const id = draggedId
      draggedId = null
      if (z === 'inside') {
        ws.movePage(id, page.id, null)
        useExpanded.getState().expand([page.id])
      } else if (z === 'before') {
        ws.movePage(id, page.parentId, page.id)
      } else {
        const sibs = childrenOf(ws.pages, page.parentId).filter((p) => p.id !== id)
        const next = sibs[sibs.findIndex((p) => p.id === page.id) + 1]
        ws.movePage(id, page.parentId, next?.id ?? null)
      }
      return
    }
    const files = Array.from(e.dataTransfer.files).filter(isPdf)
    if (files.length) {
      useExpanded.getState().expand([page.id])
      void importPdfs(files, page.id)
    }
  }

  return (
    <>
      <div
        ref={rowRef}
        className={`tree-row ${active ? 'is-active' : ''} ${zone ? `drop-${zone}` : ''}`}
        style={{ paddingLeft: 6 + depth * 14 }}
        draggable={!renaming && !flat}
        onDragStart={(e) => {
          draggedId = page.id
          e.dataTransfer.setData(PAGE_MIME, page.id)
          e.dataTransfer.effectAllowed = 'move'
        }}
        onDragEnd={() => {
          draggedId = null
          setZone(null)
        }}
        onDragOver={onDragOver}
        onDragLeave={() => setZone(null)}
        onDrop={onDrop}
        onClick={(e) => !renaming && openFromClick(e, page.id)}
        onMouseDown={(e) => {
          if (e.button === 1) e.preventDefault()
        }}
        onAuxClick={(e) => {
          if (e.button !== 1 || renaming) return
          e.preventDefault()
          openFromClick(e, page.id)
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          setMenu({ x: e.clientX, y: e.clientY })
        }}
        onDoubleClick={() => setRenaming(true)}
      >
        <button
          className={`tree-chevron ${isOpen ? 'is-open' : ''} ${!flat && kids.length ? '' : 'is-leaf'}`}
          onClick={(e) => {
            e.stopPropagation()
            if (!flat) useExpanded.getState().toggle(page.id)
          }}
          tabIndex={-1}
        >
          <ChevronRight size={14} />
        </button>
        <span
          className="tree-icon"
          onClick={(e) => {
            e.stopPropagation()
            setEmoji((e.currentTarget as HTMLElement).getBoundingClientRect())
          }}
        >
          <PageIcon page={page} size={16} />
        </span>
        {renaming ? (
          <input
            className="tree-rename"
            autoFocus
            defaultValue={page.title}
            placeholder={pageTitle({ ...page, title: '' })}
            onClick={(e) => e.stopPropagation()}
            onFocus={(e) => e.currentTarget.select()}
            onBlur={(e) => {
              useWorkspace.getState().updatePage(page.id, { title: e.currentTarget.value.trim() })
              setRenaming(false)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') setRenaming(false)
            }}
          />
        ) : (
          <>
            <span className={`tree-title ${page.title ? '' : 'is-untitled'}`}>{pageTitle(page)}</span>
            <TreeMeta page={page} />
          </>
        )}
        <span className="tree-tools">
          <button
            className="icon-btn small"
            title="Altre azioni"
            onClick={(e) => {
              e.stopPropagation()
              setMenu(e.currentTarget.getBoundingClientRect())
            }}
          >
            <MoreHorizontal size={15} />
          </button>
          {!flat && (
            <button
              className="icon-btn small"
              title="Aggiungi una pagina dentro"
              onClick={(e) => {
                e.stopPropagation()
                useExpanded.getState().expand([page.id])
                setAddMenu(e.currentTarget.getBoundingClientRect())
              }}
            >
              <Plus size={15} />
            </button>
          )}
        </span>
      </div>

      {!flat && isOpen && (
        <>
          {kids.map((k) => (
            <TreeRow key={k.id} page={k} depth={depth + 1} />
          ))}
          {kids.length === 0 && (
            <div className="tree-empty" style={{ paddingLeft: 30 + depth * 14 }}>
              Nessuna pagina all'interno
            </div>
          )}
        </>
      )}

      {menu && (
        <Menu
          anchor={menu}
          onClose={() => setMenu(null)}
          items={pageMenuItems(page, {
            rename: () => setRenaming(true),
            pickIcon: () => rowRef.current && setEmoji(rowRef.current.getBoundingClientRect())
          })}
        />
      )}
      {addMenu && <Menu anchor={addMenu} onClose={() => setAddMenu(null)} items={newChildItems(page.id)} />}
      {emoji && (
        <EmojiPicker
          anchor={emoji}
          onClose={() => setEmoji(null)}
          onPick={(icon) => useWorkspace.getState().updatePage(page.id, { icon })}
        />
      )}
    </>
  )
}
