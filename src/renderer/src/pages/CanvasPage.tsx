import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTabActiveRef } from '@/lib/tabActive'
import type { Editor } from '@tiptap/react'
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Copy,
  FileText,
  ImageIcon,
  Maximize,
  Minus,
  Palette,
  Plus,
  Sigma,
  Trash2,
  Type,
  ExternalLink,
  ChevronLeft,
  ChevronRight
} from 'lucide-react'
import type { CanvasData, CanvasItem, DocJSON, PageMeta } from '@shared/types'
import { newId } from '@/lib/ids'
import { storage } from '@/lib/storage'
import { isImage, isPdf, pickFiles } from '@/lib/files'
import { useAssetUrl, usePdfDoc } from '@/lib/hooks'
import { renderMath } from '@/lib/katex'
import { openPdfAsset } from '@/lib/actions'
import { updateContent } from '@/store/content'
import { useWorkspace } from '@/store/workspace'
import { pdfFilter, useSettings } from '@/store/settings'
import { useMathEditor } from '@/store/mathEditor'
import { toast } from '@/store/ui'
import { NoteEditor } from '@/editor/NoteEditor'
import { PdfView, type PdfViewApi } from '@/pdf/PdfView'
import { Menu, type Anchor, type MenuItem } from '@/components/Popover'
import { usePageContent } from './usePageContent'
import { kbd } from '@/lib/platform'

/**
 * Lavagna: uno spazio infinito dove mettere schede di testo, formule,
 * immagini e PDF in qualsiasi punto, spostarli e ridimensionarli liberamente.
 *
 * - trascina lo sfondo per spostarti, rotellina per scorrere, Ctrl+rotellina per lo zoom;
 * - doppio clic sullo sfondo: nuova scheda di testo;
 * - doppio clic su una scheda: la modifichi; Canc la elimina.
 */

const EMPTY: CanvasData = { items: [], viewport: { x: 80, y: 60, zoom: 1 } }
const CARD_COLORS = ['default', 'yellow', 'blue', 'green', 'pink', 'purple'] as const
const CARD_COLOR_NAMES: Record<string, string> = {
  default: 'Bianco',
  yellow: 'Giallo',
  blue: 'Azzurro',
  green: 'Verde',
  pink: 'Rosa',
  purple: 'Viola'
}
type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
const HANDLES: Handle[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']

function docText(doc: DocJSON | undefined): string {
  if (!doc) return ''
  const out: string[] = []
  const walk = (n: DocJSON): void => {
    if (n.text) out.push(n.text)
    if (n.type === 'inlineMath' || n.type === 'blockMath') out.push(String(n.attrs?.latex ?? ''))
    n.content?.forEach(walk)
  }
  walk(doc)
  return out.join(' ')
}

function hasMedia(doc: DocJSON | undefined): boolean {
  if (!doc) return false
  if (doc.type === 'image' || doc.type === 'pdfEmbed' || doc.type === 'horizontalRule') return true
  return (doc.content ?? []).some(hasMedia)
}

export function CanvasPage({ page }: { page: PageMeta }) {
  const content = usePageContent(page.id)
  if (!content) return <div className="page-loading" />
  return <Board key={page.id} page={page} initial={content.canvas ?? EMPTY} />
}

function Board({ page, initial }: { page: PageMeta; initial: CanvasData }) {
  // Una formula rimasta vuota (app chiusa mentre la si scriveva) non serve a nulla.
  const [items, setItemsState] = useState<CanvasItem[]>(() =>
    initial.items.filter((i) => i.type !== 'math' || Boolean(i.latex?.trim()))
  )
  const [vp, setVpState] = useState(initial.viewport)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ anchor: Anchor; id: string } | null>(null)
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [autoEdit, setAutoEdit] = useState<string | null>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const visibleRef = useTabActiveRef()
  const itemsRef = useRef(items)
  const vpRef = useRef(vp)
  const selectedRef = useRef(selected)
  selectedRef.current = selected
  const editors = useRef(new Map<string, Editor>())
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // --- Salvataggio -----------------------------------------------------------
  // Ogni modifica passa subito alla copia in memoria del quaderno (che la scrive
  // su disco poco dopo): cambiando pagina o chiudendo l'app non si perde nulla.
  const updateSearch = useCallback(() => {
    const text = itemsRef.current
      .map((i) => (i.type === 'text' ? docText(i.doc) : i.type === 'math' ? (i.latex ?? '') : ''))
      .filter(Boolean)
      .join('\n')
    useWorkspace.getState().setSearchText(page.id, text)
  }, [page.id])

  const persist = useCallback(() => {
    updateContent(page.id, { canvas: { items: itemsRef.current, viewport: vpRef.current } })
    if (searchTimer.current) clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(updateSearch, 1000)
  }, [page.id, updateSearch])

  useEffect(
    () => () => {
      if (searchTimer.current) {
        clearTimeout(searchTimer.current)
        updateSearch()
      }
    },
    [updateSearch]
  )

  const setItems = useCallback(
    (next: CanvasItem[] | ((list: CanvasItem[]) => CanvasItem[])) => {
      const value = typeof next === 'function' ? next(itemsRef.current) : next
      itemsRef.current = value
      setItemsState(value)
      persist()
    },
    [persist]
  )

  const setVp = useCallback(
    (next: CanvasData['viewport'] | ((v: CanvasData['viewport']) => CanvasData['viewport'])) => {
      const value = typeof next === 'function' ? next(vpRef.current) : next
      vpRef.current = value
      setVpState(value)
      persist()
    },
    [persist]
  )

  // --- Coordinate --------------------------------------------------------------
  const toWorld = useCallback((clientX: number, clientY: number) => {
    const r = boardRef.current!.getBoundingClientRect()
    const v = vpRef.current
    return { x: (clientX - r.left - v.x) / v.zoom, y: (clientY - r.top - v.y) / v.zoom }
  }, [])

  const viewCenter = useCallback(() => {
    const r = boardRef.current!.getBoundingClientRect()
    return toWorld(r.left + r.width / 2, r.top + r.height / 2)
  }, [toWorld])

  const maxZ = (): number => itemsRef.current.reduce((m, i) => Math.max(m, i.z), 0)

  // --- Modifica degli elementi ----------------------------------------------
  const patchItem = useCallback((id: string, patch: Partial<CanvasItem>) => {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)))
  }, [])

  const addItem = useCallback((item: Omit<CanvasItem, 'id' | 'z'>, edit = false): CanvasItem => {
    const full: CanvasItem = { ...item, id: newId(), z: maxZ() + 1 }
    setItems((list) => [...list, full])
    setSelected(new Set([full.id]))
    if (edit) setEditing(full.id)
    return full
  }, [])

  const removeItems = useCallback((ids: Set<string>) => {
    if (!ids.size) return
    const removed = itemsRef.current.filter((i) => ids.has(i.id))
    setItems((list) => list.filter((i) => !ids.has(i.id)))
    setSelected(new Set())
    setEditing(null)
    toast(removed.length === 1 ? 'Elemento eliminato' : `${removed.length} elementi eliminati`, 'info', {
      label: 'Annulla',
      run: () => setItems((list) => [...list, ...removed])
    })
  }, [])

  const duplicate = useCallback((ids: Set<string>) => {
    let z = maxZ()
    const copies = itemsRef.current
      .filter((i) => ids.has(i.id))
      .map((i) => ({ ...structuredClone(i), id: newId(), x: i.x + 24, y: i.y + 24, z: ++z }))
    setItems((list) => [...list, ...copies])
    setSelected(new Set(copies.map((c) => c.id)))
  }, [])

  const addFiles = useCallback(
    async (files: File[], at?: { x: number; y: number }) => {
      let pos = at ?? viewCenter()
      for (const f of files) {
        if (isImage(f)) {
          const meta = await storage.putAsset(f, f.name)
          const url = await storage.assetUrl(meta.id)
          const dims = await new Promise<{ w: number; h: number }>((resolve) => {
            const img = new Image()
            img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight })
            img.onerror = () => resolve({ w: 400, h: 300 })
            img.src = url
          })
          const w = Math.min(480, dims.w)
          const h = Math.round((w / dims.w) * dims.h) || 300
          addItem({ type: 'image', assetId: meta.id, x: pos.x - w / 2, y: pos.y - h / 2, w, h })
        } else if (isPdf(f)) {
          const meta = await storage.putAsset(f, f.name)
          addItem({ type: 'pdf', assetId: meta.id, x: pos.x - 240, y: pos.y - 320, w: 480, h: 640, page: 1, name: f.name })
        } else {
          toast(`${f.name}: si possono aggiungere solo immagini e PDF`, 'error')
          continue
        }
        pos = { x: pos.x + 32, y: pos.y + 32 }
      }
    },
    [addItem, viewCenter]
  )

  // --- Zoom e spostamento della vista -----------------------------------------
  const zoomAt = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const r = boardRef.current!.getBoundingClientRect()
    const cx = clientX ?? r.left + r.width / 2
    const cy = clientY ?? r.top + r.height / 2
    setVp((v) => {
      const zoom = Math.max(0.1, Math.min(4, v.zoom * factor))
      const k = zoom / v.zoom
      return { zoom, x: cx - r.left - (cx - r.left - v.x) * k, y: cy - r.top - (cy - r.top - v.y) * k }
    })
  }, [])

  const fitAll = useCallback(() => {
    const list = itemsRef.current
    const r = boardRef.current!.getBoundingClientRect()
    if (!list.length) {
      setVp({ x: 80, y: 60, zoom: 1 })
      return
    }
    const minX = Math.min(...list.map((i) => i.x))
    const minY = Math.min(...list.map((i) => i.y))
    const maxX = Math.max(...list.map((i) => i.x + i.w))
    const maxY = Math.max(...list.map((i) => i.y + i.h))
    const pad = 60
    const zoom = Math.max(0.1, Math.min(1.5, Math.min((r.width - pad * 2) / (maxX - minX), (r.height - pad * 2) / (maxY - minY))))
    setVp({
      zoom,
      x: (r.width - (maxX - minX) * zoom) / 2 - minX * zoom,
      y: (r.height - (maxY - minY) * zoom) / 2 - minY * zoom
    })
  }, [])

  useEffect(() => {
    const el = boardRef.current!
    const onWheel = (e: WheelEvent): void => {
      // Dentro una scheda in modifica o un PDF attivo la rotellina scorre il loro contenuto.
      const t = e.target as HTMLElement
      if (!e.ctrlKey && t.closest('.cv-item.is-editing')) return
      e.preventDefault()
      if (e.ctrlKey || e.metaKey) {
        zoomAt(Math.exp(-e.deltaY / (e.deltaMode === 1 ? 20 : 300)), e.clientX, e.clientY)
      } else {
        const k = e.deltaMode === 1 ? 20 : 1
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX
        const dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY
        setVp((v) => ({ ...v, x: v.x - dx * k, y: v.y - dy * k }))
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  // --- Puntatore sullo sfondo: spostare la vista o selezionare con un riquadro ----
  const onBoardPointerDown = (e: React.PointerEvent): void => {
    if (e.target !== e.currentTarget && !(e.target as HTMLElement).classList.contains('cv-world')) return
    if (e.button !== 0 && e.button !== 1) return
    setEditing(null)
    setMenu(null)
    useMathEditor.getState().close()
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    const start = { x: e.clientX, y: e.clientY }
    if (e.shiftKey && e.button === 0) {
      // Selezione a riquadro.
      const w0 = toWorld(e.clientX, e.clientY)
      const base = new Set(selectedRef.current)
      const move = (ev: PointerEvent): void => {
        const w1 = toWorld(ev.clientX, ev.clientY)
        const box = { x: Math.min(w0.x, w1.x), y: Math.min(w0.y, w1.y), w: Math.abs(w1.x - w0.x), h: Math.abs(w1.y - w0.y) }
        setMarquee(box)
        const hit = itemsRef.current.filter(
          (i) => i.x < box.x + box.w && i.x + i.w > box.x && i.y < box.y + box.h && i.y + i.h > box.y
        )
        setSelected(new Set([...base, ...hit.map((i) => i.id)]))
      }
      const up = (): void => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        setMarquee(null)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      return
    }
    setSelected(new Set())
    const v0 = vpRef.current
    boardRef.current!.classList.add('is-panning')
    const move = (ev: PointerEvent): void => {
      setVp({ ...v0, x: v0.x + ev.clientX - start.x, y: v0.y + ev.clientY - start.y })
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      boardRef.current?.classList.remove('is-panning')
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // --- Puntatore su un elemento: selezione e trascinamento ----------------------
  const onItemPointerDown = (e: React.PointerEvent, item: CanvasItem): void => {
    if (e.button !== 0) return
    if (editing === item.id) return
    if ((e.target as HTMLElement).closest('.cv-handle, .cv-pdf-bar button, .cv-pdf-bar input')) return
    e.stopPropagation()
    setMenu(null)
    if (editing) setEditing(null)
    let sel = selectedRef.current
    if (e.shiftKey) {
      sel = new Set(sel)
      if (sel.has(item.id)) sel.delete(item.id)
      else sel.add(item.id)
    } else if (!sel.has(item.id)) {
      sel = new Set([item.id])
    }
    setSelected(sel)
    // In primo piano chi viene toccato.
    if (item.z < maxZ()) patchItem(item.id, { z: maxZ() + 1 })

    const start = { x: e.clientX, y: e.clientY }
    const origins = new Map(itemsRef.current.filter((i) => sel.has(i.id)).map((i) => [i.id, { x: i.x, y: i.y }]))
    let moved = false
    const move = (ev: PointerEvent): void => {
      const zoom = vpRef.current.zoom
      const dx = (ev.clientX - start.x) / zoom
      const dy = (ev.clientY - start.y) / zoom
      if (!moved && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 3) return
      moved = true
      setItems((list) =>
        list.map((i) => {
          const o = origins.get(i.id)
          return o ? { ...i, x: Math.round(o.x + dx), y: Math.round(o.y + dy) } : i
        })
      )
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const onHandlePointerDown = (e: React.PointerEvent, item: CanvasItem, handle: Handle): void => {
    e.preventDefault()
    e.stopPropagation()
    const start = { x: e.clientX, y: e.clientY }
    const o = { x: item.x, y: item.y, w: item.w, h: item.h }
    const ratio = o.w / o.h
    const keepRatio = item.type === 'image'
    const minW = item.type === 'math' ? 60 : 120
    const minH = item.type === 'math' ? 30 : 60
    const move = (ev: PointerEvent): void => {
      const zoom = vpRef.current.zoom
      const dx = (ev.clientX - start.x) / zoom
      const dy = (ev.clientY - start.y) / zoom
      let { x, y, w, h } = o
      if (handle.includes('e')) w = o.w + dx
      if (handle.includes('w')) w = o.w - dx
      if (handle.includes('s')) h = o.h + dy
      if (handle.includes('n')) h = o.h - dy
      w = Math.max(minW, w)
      h = Math.max(minH, h)
      // Le immagini mantengono le proporzioni (Maiusc per deformarle).
      if (keepRatio !== ev.shiftKey && handle.length === 2) {
        if (w / h > ratio) h = w / ratio
        else w = h * ratio
      }
      if (handle.includes('w')) x = o.x + o.w - w
      if (handle.includes('n')) y = o.y + o.h - h
      patchItem(item.id, { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) })
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      document.body.classList.remove('is-resizing')
    }
    document.body.classList.add('is-resizing')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // --- Tastiera ------------------------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable="true"]')) return
      if (!boardRef.current?.isConnected || !visibleRef.current) return
      const sel = selectedRef.current
      const mod = e.ctrlKey || e.metaKey
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel.size) {
        e.preventDefault()
        removeItems(sel)
      } else if (mod && e.key.toLowerCase() === 'd' && sel.size) {
        e.preventDefault()
        duplicate(sel)
      } else if (mod && e.key.toLowerCase() === 'a') {
        e.preventDefault()
        setSelected(new Set(itemsRef.current.map((i) => i.id)))
      } else if (e.key === 'Escape') {
        setSelected(new Set())
        setEditing(null)
      } else if (sel.size && e.key.startsWith('Arrow')) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        setItems((list) => list.map((i) => (sel.has(i.id) ? { ...i, x: i.x + dx, y: i.y + dy } : i)))
      } else if (sel.size === 1 && e.key === 'Enter') {
        const it = itemsRef.current.find((i) => sel.has(i.id))
        if (it && (it.type === 'text' || it.type === 'pdf')) {
          e.preventDefault()
          setEditing(it.id)
        }
      } else if (mod && (e.key === '+' || e.key === '=')) {
        e.preventDefault()
        zoomAt(1.2)
      } else if (mod && e.key === '-') {
        e.preventDefault()
        zoomAt(1 / 1.2)
      } else if (mod && e.key === '0') {
        e.preventDefault()
        fitAll()
      }
    }
    const onPaste = (e: ClipboardEvent): void => {
      const t = e.target as HTMLElement
      if (!visibleRef.current || t.closest('input, textarea, [contenteditable="true"]')) return
      const files = Array.from(e.clipboardData?.files ?? [])
      if (files.length) {
        e.preventDefault()
        void addFiles(files)
        return
      }
      const text = e.clipboardData?.getData('text/plain')?.trim()
      if (text) {
        e.preventDefault()
        const c = viewCenter()
        addItem({
          type: 'text',
          x: c.x - 140,
          y: c.y - 40,
          w: 280,
          h: 80,
          doc: { type: 'doc', content: text.split(/\n{2,}/).map((p) => ({ type: 'paragraph', content: [{ type: 'text', text: p }] })) }
        })
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('paste', onPaste)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('paste', onPaste)
    }
  }, [addFiles, addItem, duplicate, fitAll, removeItems, viewCenter, zoomAt])

  // Smettendo di modificare una scheda se ne salva subito il testo (senza
  // aspettare la pausa dell'editor); se è rimasta vuota, sparisce.
  const prevEditing = useRef<string | null>(null)
  useEffect(() => {
    const prev = prevEditing.current
    prevEditing.current = editing
    if (!prev || prev === editing) return
    const it = itemsRef.current.find((i) => i.id === prev)
    if (it?.type !== 'text') return
    const ed = editors.current.get(prev)
    const doc = ed && !ed.isDestroyed ? (ed.getJSON() as DocJSON) : it.doc
    if (!docText(doc).trim() && !hasMedia(doc)) {
      setItems((list) => list.filter((i) => i.id !== prev))
    } else if (doc !== it.doc) {
      setItems((list) => list.map((i) => (i.id === prev ? { ...i, doc } : i)))
    }
  }, [editing, setItems])

  // Entrando in modifica di una scheda il cursore va subito nel testo (gli
  // effetti dei figli sono già passati: l'editor è registrato e modificabile).
  useEffect(() => {
    if (!editing) return
    const ed = editors.current.get(editing)
    if (!ed || ed.isDestroyed) return
    ed.view.focus()
    ed.commands.focus('end')
  }, [editing])

  // --- Aggiunta dalla barra ----------------------------------------------------
  const addText = (at?: { x: number; y: number }): void => {
    const c = at ?? viewCenter()
    addItem({ type: 'text', x: c.x - 140, y: c.y - 30, w: 280, h: 60 }, true)
  }

  const editMath = (item: CanvasItem, el: HTMLElement): void => {
    useMathEditor.getState().open({
      anchor: el,
      latex: item.latex ?? '',
      display: true,
      onChange: (latex) => patchItem(item.id, { latex }),
      onClose: (latex) => {
        if (!latex.trim()) setItems((list) => list.filter((i) => i.id !== item.id))
      },
      onDelete: () => setItems((list) => list.filter((i) => i.id !== item.id))
    })
  }

  const addMath = (): void => {
    const c = viewCenter()
    const it = addItem({ type: 'math', x: c.x - 120, y: c.y - 30, w: 240, h: 64, latex: '' })
    // La finestrella si apre appena l'elemento compare (vedi `autoEdit` nell'elemento).
    setAutoEdit(it.id)
  }

  const itemMenu = (item: CanvasItem): MenuItem[] => {
    const ids = selectedRef.current.has(item.id) ? selectedRef.current : new Set([item.id])
    const list: MenuItem[] = []
    if (item.type === 'text') {
      list.push({
        label: 'Colore',
        icon: Palette,
        submenu: CARD_COLORS.map((c) => ({
          label: CARD_COLOR_NAMES[c],
          checked: (item.color ?? 'default') === c,
          onClick: () => patchItem(item.id, { color: c })
        }))
      })
    }
    if (item.type === 'pdf' && item.assetId) {
      list.push({
        label: 'Apri nel lettore PDF',
        icon: ExternalLink,
        onClick: () => openPdfAsset(item.assetId!, item.name ?? 'Documento.pdf', page.id, item.page)
      })
    }
    list.push(
      { label: 'Porta in primo piano', icon: ArrowUpToLine, onClick: () => patchItem(item.id, { z: maxZ() + 1 }) },
      {
        label: 'Porta in fondo',
        icon: ArrowDownToLine,
        onClick: () => patchItem(item.id, { z: Math.min(...itemsRef.current.map((i) => i.z)) - 1 })
      },
      { label: 'Duplica', icon: Copy, hint: kbd('Ctrl+D'), onClick: () => duplicate(ids) },
      { separator: true },
      { label: 'Elimina', icon: Trash2, danger: true, hint: 'Canc', onClick: () => removeItems(ids) }
    )
    return list
  }

  const sorted = useMemo(() => [...items].sort((a, b) => a.z - b.z), [items])
  const single = selected.size === 1 ? [...selected][0] : null

  return (
    <div className="canvas-page">
      <div
        ref={boardRef}
        className="canvas-board"
        style={{
          ['--zoom' as string]: vp.zoom,
          backgroundPosition: `${vp.x}px ${vp.y}px`,
          backgroundSize: `${24 * vp.zoom}px ${24 * vp.zoom}px`
        }}
        onPointerDown={onBoardPointerDown}
        onDoubleClick={(e) => {
          if (e.target !== e.currentTarget && !(e.target as HTMLElement).classList.contains('cv-world')) return
          addText(toWorld(e.clientX, e.clientY))
        }}
        onDragOver={(e) => {
          if (Array.from(e.dataTransfer.types).includes('Files')) e.preventDefault()
        }}
        onDrop={(e) => {
          const files = Array.from(e.dataTransfer.files)
          if (!files.length) return
          e.preventDefault()
          void addFiles(files, toWorld(e.clientX, e.clientY))
        }}
      >
        <div className="cv-world" style={{ transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})` }}>
          {sorted.map((item) => (
            <CanvasItemView
              key={item.id}
              item={item}
              pageId={page.id}
              selected={selected.has(item.id)}
              showHandles={single === item.id}
              editing={editing === item.id}
              autoEdit={autoEdit === item.id}
              onAutoEdited={() => setAutoEdit(null)}
              onPointerDown={(e) => onItemPointerDown(e, item)}
              onHandle={(e, h) => onHandlePointerDown(e, item, h)}
              onEdit={(el) => {
                if (item.type === 'math') editMath(item, el)
                else setEditing(item.id)
              }}
              onContextMenu={(e) => {
                e.preventDefault()
                if (!selectedRef.current.has(item.id)) setSelected(new Set([item.id]))
                setMenu({ anchor: { x: e.clientX, y: e.clientY }, id: item.id })
              }}
              onPatch={(p) => patchItem(item.id, p)}
              onEditor={(ed) => {
                if (ed) editors.current.set(item.id, ed)
                else editors.current.delete(item.id)
              }}
            />
          ))}
          {marquee && (
            <div
              className="cv-marquee"
              style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
            />
          )}
        </div>

        {items.length === 0 && (
          <div className="cv-empty">
            <strong>Lavagna vuota</strong>
            Doppio clic per scrivere · trascina qui immagini e PDF · {kbd('Ctrl+V')} per incollare
          </div>
        )}
      </div>

      <div className="cv-toolbar">
        <button title="Scheda di testo (doppio clic sullo sfondo)" onClick={() => addText()}>
          <Type size={17} />
          <span>Testo</span>
        </button>
        <button title="Formula LaTeX" onClick={addMath}>
          <Sigma size={17} />
          <span>Formula</span>
        </button>
        <button
          title="Immagine"
          onClick={() =>
            void pickFiles('image/*').then((f) => {
              if (f.length) void addFiles(f)
            })
          }
        >
          <ImageIcon size={17} />
          <span>Immagine</span>
        </button>
        <button
          title="PDF"
          onClick={() =>
            void pickFiles('application/pdf,.pdf').then((f) => {
              if (f.length) void addFiles(f)
            })
          }
        >
          <FileText size={17} />
          <span>PDF</span>
        </button>
        <span className="sep" />
        <button title={kbd('Riduci (Ctrl −)')} onClick={() => zoomAt(1 / 1.2)}>
          <Minus size={16} />
        </button>
        <button className="cv-zoom" title="Torna al 100%" onClick={() => setVp((v) => ({ ...v, zoom: 1 }))}>
          {Math.round(vp.zoom * 100)}%
        </button>
        <button title={kbd('Ingrandisci (Ctrl +)')} onClick={() => zoomAt(1.2)}>
          <Plus size={16} />
        </button>
        <button title={kbd('Mostra tutto (Ctrl+0)')} onClick={fitAll}>
          <Maximize size={16} />
        </button>
      </div>

      {menu && (() => {
        const it = items.find((i) => i.id === menu.id)
        return it ? <Menu anchor={menu.anchor} onClose={() => setMenu(null)} items={itemMenu(it)} /> : null
      })()}
    </div>
  )
}

// --- Singolo elemento ---------------------------------------------------------------

interface ItemProps {
  item: CanvasItem
  pageId: string
  selected: boolean
  showHandles: boolean
  editing: boolean
  /** Elemento appena creato da aprire subito in modifica (formule). */
  autoEdit: boolean
  onAutoEdited(): void
  onPointerDown(e: React.PointerEvent): void
  onHandle(e: React.PointerEvent, h: Handle): void
  onEdit(el: HTMLElement): void
  onContextMenu(e: React.MouseEvent): void
  onPatch(p: Partial<CanvasItem>): void
  onEditor(e: Editor | null): void
}

function CanvasItemView(props: ItemProps) {
  const { item, selected, showHandles, editing } = props
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!props.autoEdit || !ref.current) return
    props.onEdit(ref.current)
    props.onAutoEdited()
  }, [props.autoEdit])
  const cls = [
    'cv-item',
    `cv-${item.type}`,
    item.type === 'text' ? `cv-color-${item.color ?? 'default'}` : '',
    selected ? 'is-selected' : '',
    editing ? 'is-editing' : ''
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      ref={ref}
      data-item={item.id}
      className={cls}
      style={{
        left: item.x,
        top: item.y,
        width: item.w,
        height: item.type === 'text' ? undefined : item.h,
        minHeight: item.type === 'text' ? item.h : undefined,
        zIndex: item.z
      }}
      onPointerDown={props.onPointerDown}
      onDoubleClick={(e) => {
        e.stopPropagation()
        if (!editing && ref.current) props.onEdit(ref.current)
      }}
      onContextMenu={props.onContextMenu}
    >
      {item.type === 'text' && (
        <NoteEditor
          pageId={props.pageId}
          initial={item.doc}
          variant="card"
          editable={editing}
          placeholder="Scrivi qui…"
          onReady={props.onEditor}
          onChange={(doc) => props.onPatch({ doc })}
        />
      )}
      {item.type === 'image' && <CanvasImage assetId={item.assetId} />}
      {item.type === 'math' && <CanvasMath latex={item.latex ?? ''} height={item.h} />}
      {item.type === 'pdf' && (
        <CanvasPdf item={item} active={editing} pageId={props.pageId} onPage={(p) => props.onPatch({ page: p })} />
      )}
      {showHandles &&
        !editing &&
        HANDLES.filter((h) => item.type !== 'text' || !h.includes('n') || h.length === 2).map((h) => (
          <div key={h} className={`cv-handle cv-h-${h}`} onPointerDown={(e) => props.onHandle(e, h)} />
        ))}
    </div>
  )
}

function CanvasImage({ assetId }: { assetId?: string }) {
  const url = useAssetUrl(assetId)
  return url ? <img src={url} alt="" draggable={false} /> : <div className="cv-loading">Caricamento…</div>
}

function CanvasMath({ latex, height }: { latex: string; height: number }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (ref.current) renderMath(ref.current, latex || '\\text{Formula}', true)
  }, [latex])
  return (
    <div className={`cv-math-body ${latex ? '' : 'is-empty'}`} style={{ fontSize: Math.max(12, height * 0.32) }}>
      <div ref={ref} />
    </div>
  )
}

function CanvasPdf({
  item,
  active,
  pageId,
  onPage
}: {
  item: CanvasItem
  active: boolean
  pageId: string
  onPage(p: number): void
}) {
  const load = usePdfDoc(item.assetId)
  const view = useSettings((s) => s.pdf)
  const apiRef = useRef<PdfViewApi | null>(null)
  const [cur, setCur] = useState(item.page ?? 1)
  const [total, setTotal] = useState(0)

  useEffect(() => {
    if (cur === item.page) return
    const t = setTimeout(() => onPage(cur), 600)
    return () => clearTimeout(t)
  }, [cur])

  return (
    <div className="cv-pdf-inner">
      <div className="cv-pdf-bar">
        <FileText size={14} />
        <span className="cv-pdf-name">{item.name ?? 'PDF'}</span>
        <button title="Pagina precedente" onClick={() => apiRef.current?.prev()}>
          <ChevronLeft size={14} />
        </button>
        <span className="cv-pdf-page">
          {cur}/{total || '…'}
        </span>
        <button title="Pagina successiva" onClick={() => apiRef.current?.next()}>
          <ChevronRight size={14} />
        </button>
        <button
          title="Apri nel lettore PDF"
          onClick={() => item.assetId && openPdfAsset(item.assetId, item.name ?? 'Documento.pdf', pageId, cur)}
        >
          <ExternalLink size={14} />
        </button>
      </div>
      <div className={`cv-pdf-body ${active ? 'is-active' : ''}`}>
        {load.status === 'ready' && (
          <PdfView
            doc={load.doc}
            initialPage={item.page}
            initialScale="page-width"
            filter={pdfFilter(view)}
            dark={view.invert >= 0.5}
            onReady={(api) => (apiRef.current = api)}
            onPageChange={(p, t) => {
              setCur(p)
              setTotal(t)
            }}
          />
        )}
        {load.status === 'error' && <div className="cv-loading">{load.error}</div>}
        {!active && <div className="cv-pdf-shield" title="Doppio clic per sfogliare e selezionare il testo" />}
      </div>
    </div>
  )
}
