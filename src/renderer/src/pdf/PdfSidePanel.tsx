import { memo, useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { ChevronRight, MessageSquare, Trash2 } from 'lucide-react'
import type { Highlight } from '@shared/types'

/**
 * Pannello a sinistra del lettore: miniature delle pagine, indice del
 * documento (se il PDF ne ha uno) ed elenco delle evidenziazioni.
 */

export type SideTab = 'thumbs' | 'outline' | 'highlights'

interface Props {
  doc: PDFDocumentProxy
  tab: SideTab
  onTab(t: SideTab): void
  current: number
  filter: string
  highlights: Highlight[]
  onPage(page: number): void
  onDest(dest: unknown): void
  onHighlight(h: Highlight): void
  onDeleteHighlight(id: string): void
}

export function PdfSidePanel(props: Props) {
  return (
    <div className="pdf-side">
      <div className="pdf-side-tabs">
        <button className={props.tab === 'thumbs' ? 'on' : ''} onClick={() => props.onTab('thumbs')}>
          Pagine
        </button>
        <button className={props.tab === 'outline' ? 'on' : ''} onClick={() => props.onTab('outline')}>
          Indice
        </button>
        <button className={props.tab === 'highlights' ? 'on' : ''} onClick={() => props.onTab('highlights')}>
          Evidenziati{props.highlights.length ? ` (${props.highlights.length})` : ''}
        </button>
      </div>
      <div className="pdf-side-body">
        {props.tab === 'thumbs' && (
          <Thumbnails doc={props.doc} current={props.current} filter={props.filter} onPage={props.onPage} />
        )}
        {props.tab === 'outline' && <Outline doc={props.doc} onDest={props.onDest} />}
        {props.tab === 'highlights' && (
          <HighlightList items={props.highlights} onPick={props.onHighlight} onDelete={props.onDeleteHighlight} />
        )}
      </div>
    </div>
  )
}

// --- Miniature -------------------------------------------------------------------

const Thumb = memo(function Thumb({ doc, n, active, onPage }: { doc: PDFDocumentProxy; n: number; active: boolean; onPage(p: number): void }) {
  const ref = useRef<HTMLButtonElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [ratio, setRatio] = useState(1.414)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    let cancelled = false
    let task: { cancel(): void } | null = null
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return
        io.disconnect()
        void doc.getPage(n).then((page) => {
          if (cancelled || !canvasRef.current) return
          const base = page.getViewport({ scale: 1 })
          setRatio(base.height / base.width)
          const scale = (130 * window.devicePixelRatio) / base.width
          const viewport = page.getViewport({ scale })
          const canvas = canvasRef.current
          canvas.width = Math.ceil(viewport.width)
          canvas.height = Math.ceil(viewport.height)
          const t = page.render({ canvas, viewport })
          task = t
          t.promise.catch(() => undefined)
        })
      },
      { rootMargin: '300px' }
    )
    io.observe(el)
    return () => {
      cancelled = true
      io.disconnect()
      task?.cancel()
    }
  }, [doc, n])

  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' })
  }, [active])

  return (
    <button ref={ref} className={`pdf-thumb ${active ? 'is-active' : ''}`} onClick={() => onPage(n)}>
      <span className="pdf-thumb-img" style={{ aspectRatio: `1 / ${ratio}` }}>
        <canvas ref={canvasRef} />
      </span>
      <span className="pdf-thumb-n">{n}</span>
    </button>
  )
})

function Thumbnails({ doc, current, filter, onPage }: { doc: PDFDocumentProxy; current: number; filter: string; onPage(p: number): void }) {
  const pages = Array.from({ length: doc.numPages }, (_, i) => i + 1)
  return (
    <div className="pdf-thumbs" style={{ ['--pdf-filter' as string]: filter }}>
      {pages.map((n) => (
        <Thumb key={n} doc={doc} n={n} active={n === current} onPage={onPage} />
      ))}
    </div>
  )
}

// --- Indice ------------------------------------------------------------------------

interface OutlineItem {
  title: string
  dest: unknown
  url?: string | null
  items: OutlineItem[]
}

function Outline({ doc, onDest }: { doc: PDFDocumentProxy; onDest(d: unknown): void }) {
  const [items, setItems] = useState<OutlineItem[] | null>(null)
  useEffect(() => {
    let alive = true
    void doc
      .getOutline()
      .then((o) => alive && setItems((o as unknown as OutlineItem[]) ?? []))
      .catch(() => alive && setItems([]))
    return () => {
      alive = false
    }
  }, [doc])
  if (!items) return <div className="pdf-side-empty">Caricamento…</div>
  if (!items.length) return <div className="pdf-side-empty">Questo PDF non ha un indice.</div>
  return (
    <div className="pdf-outline">
      {items.map((it, i) => (
        <OutlineNode key={i} item={it} depth={0} onDest={onDest} />
      ))}
    </div>
  )
}

function OutlineNode({ item, depth, onDest }: { item: OutlineItem; depth: number; onDest(d: unknown): void }) {
  const [open, setOpen] = useState(depth < 1)
  const has = item.items?.length > 0
  return (
    <>
      <div className="pdf-outline-row" style={{ paddingLeft: 4 + depth * 14 }}>
        <button className={`tree-chevron ${open ? 'is-open' : ''} ${has ? '' : 'is-leaf'}`} onClick={() => setOpen(!open)}>
          <ChevronRight size={13} />
        </button>
        <button
          className="pdf-outline-title"
          title={item.title}
          onClick={() => {
            if (item.dest) onDest(item.dest)
            else if (item.url) window.open(item.url, '_blank')
          }}
        >
          {item.title}
        </button>
      </div>
      {open && has && item.items.map((c, i) => <OutlineNode key={i} item={c} depth={depth + 1} onDest={onDest} />)}
    </>
  )
}

// --- Evidenziazioni ---------------------------------------------------------------

function HighlightList({
  items,
  onPick,
  onDelete
}: {
  items: Highlight[]
  onPick(h: Highlight): void
  onDelete(id: string): void
}) {
  if (!items.length) {
    return (
      <div className="pdf-side-empty">
        Seleziona del testo nel PDF e scegli un colore per evidenziarlo. Le evidenziazioni compaiono qui.
      </div>
    )
  }
  const sorted = [...items].sort((a, b) => a.page - b.page || (a.rects[0]?.y ?? 0) - (b.rects[0]?.y ?? 0))
  return (
    <div className="pdf-hl-list">
      {sorted.map((h) => (
        <div key={h.id} className={`pdf-hl-item hl-${h.color}`} onClick={() => onPick(h)}>
          <div className="pdf-hl-meta">
            <span>Pagina {h.page}</span>
            <button
              className="icon-btn small"
              title="Elimina l'evidenziazione"
              onClick={(e) => {
                e.stopPropagation()
                onDelete(h.id)
              }}
            >
              <Trash2 size={13} />
            </button>
          </div>
          <div className="pdf-hl-text">{h.text}</div>
          {h.comment && (
            <div className="pdf-hl-comment">
              <MessageSquare size={12} /> {h.comment}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
