import { useEffect, useRef, useState } from 'react'
import { NodeViewWrapper, type ReactNodeViewProps } from '@tiptap/react'
import { ChevronLeft, ChevronRight, ExternalLink, FileText, Minus, Plus, Trash2 } from 'lucide-react'
import { usePdfDoc } from '@/lib/hooks'
import { PdfView, type PdfViewApi } from '@/pdf/PdfView'
import { pdfFilter, useSettings } from '@/store/settings'
import { openPdfAsset } from '@/lib/actions'

/**
 * PDF incorporato in una nota: un piccolo lettore con le stesse impostazioni
 * notte/luminosità del lettore principale. Si ridimensiona dal bordo in basso
 * (altezza) e dall'angolo (larghezza e altezza).
 */
export function PdfEmbedView({ node, editor, selected, getPos, deleteNode }: ReactNodeViewProps) {
  const { assetId, name, page, height, width } = node.attrs as {
    assetId: string | null
    name: string
    page: number
    height: number
    width: number | null
  }
  const load = usePdfDoc(assetId)
  const view = useSettings((s) => s.pdf)
  const apiRef = useRef<PdfViewApi | null>(null)
  const [cur, setCur] = useState(page || 1)
  const [total, setTotal] = useState(0)
  const [live, setLive] = useState<{ w: number | null; h: number } | null>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const editable = editor.isEditable

  // La pagina raggiunta si ricorda, ma senza finire nella cronologia di "annulla".
  useEffect(() => {
    if (!editable || cur === page) return
    const t = setTimeout(() => {
      const pos = getPos()
      if (pos === undefined || editor.isDestroyed) return
      const n = editor.state.doc.nodeAt(pos)
      if (!n || n.type.name !== 'pdfEmbed') return
      editor.view.dispatch(
        editor.state.tr.setNodeMarkup(pos, undefined, { ...n.attrs, page: cur }).setMeta('addToHistory', false)
      )
    }, 800)
    return () => clearTimeout(t)
  }, [cur])

  function setAttrs(attrs: Record<string, unknown>): void {
    const pos = getPos()
    if (pos === undefined) return
    const n = editor.state.doc.nodeAt(pos)
    if (!n) return
    editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...n.attrs, ...attrs }))
  }

  function startResize(e: React.PointerEvent, mode: 'height' | 'both'): void {
    e.preventDefault()
    e.stopPropagation()
    const frame = frameRef.current
    if (!frame) return
    const rect = frame.getBoundingClientRect()
    const start = { x: e.clientX, y: e.clientY, w: rect.width, h: rect.height }
    const maxW = (editor.view.dom as HTMLElement).clientWidth
    let latest = { w: width, h: height }
    const move = (ev: PointerEvent): void => {
      const h = Math.round(Math.max(200, start.h + ev.clientY - start.y))
      const w = mode === 'both' ? Math.round(Math.max(280, Math.min(maxW, start.w + ev.clientX - start.x))) : width
      latest = { w: w && w >= maxW - 2 ? null : w, h }
      setLive(latest)
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      document.body.classList.remove('is-resizing')
      setLive(null)
      setAttrs({ height: latest.h, width: latest.w })
    }
    document.body.classList.add('is-resizing')
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  const h = live?.h ?? height
  const w = live ? live.w : width
  const pageId = (editor.storage as unknown as { quadernoContext?: { pageId: string | null } }).quadernoContext?.pageId ?? null

  return (
    <NodeViewWrapper className={`media-block pdf-embed ${selected ? 'is-selected' : ''}`}>
      <div className="pdf-embed-frame" ref={frameRef} style={{ width: w ? `${w}px` : undefined }}>
        <div className="pdf-embed-bar" data-drag-handle="" contentEditable={false}>
          <FileText size={15} className="pdf-embed-icon" />
          <span className="pdf-embed-name" title={name}>
            {name}
          </span>
          <div className="pdf-embed-nav" onMouseDown={(e) => e.stopPropagation()}>
            <button title="Pagina precedente" onClick={() => apiRef.current?.prev()}>
              <ChevronLeft size={15} />
            </button>
            <span className="pdf-embed-page">
              {cur} / {total || '…'}
            </span>
            <button title="Pagina successiva" onClick={() => apiRef.current?.next()}>
              <ChevronRight size={15} />
            </button>
            <span className="sep" />
            <button title="Riduci" onClick={() => apiRef.current?.zoomOut()}>
              <Minus size={15} />
            </button>
            <button title="Ingrandisci" onClick={() => apiRef.current?.zoomIn()}>
              <Plus size={15} />
            </button>
            <span className="sep" />
            <button
              title="Apri nel lettore PDF"
              onClick={() => assetId && openPdfAsset(assetId, name, pageId, cur)}
            >
              <ExternalLink size={15} />
            </button>
            {editable && (
              <button title="Rimuovi dalla nota" className="danger" onClick={() => deleteNode()}>
                <Trash2 size={15} />
              </button>
            )}
          </div>
        </div>
        <div className="pdf-embed-body" style={{ height: h }}>
          {load.status === 'ready' && (
            <PdfView
              doc={load.doc}
              initialPage={page}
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
          {load.status === 'loading' && <div className="pdf-embed-msg">Apertura del PDF…</div>}
          {load.status === 'error' && <div className="pdf-embed-msg error">{load.error}</div>}
        </div>
        {editable && (
          <>
            <div className="resize-handle bottom" onPointerDown={(e) => startResize(e, 'height')} />
            <div className="resize-handle corner" onPointerDown={(e) => startResize(e, 'both')} />
          </>
        )}
      </div>
    </NodeViewWrapper>
  )
}
