import { useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, KeyRound, Minus, Plus, X } from 'lucide-react'
import { usePdfDoc } from '@/lib/hooks'
import { pdfFilter, useSettings } from '@/store/settings'
import { PdfView, type PdfViewApi } from './PdfView'

/**
 * La soluzione dell'esame, affiancata al testo: si corregge senza passare da
 * una finestra all'altra. Usa le stesse regolazioni notte/luminosità del lettore.
 */
export function SolutionPanel({ assetId, name, onClose }: { assetId: string; name: string; onClose(): void }) {
  const load = usePdfDoc(assetId)
  const view = useSettings((s) => s.pdf)
  const apiRef = useRef<PdfViewApi | null>(null)
  const [cur, setCur] = useState(1)
  const [total, setTotal] = useState(0)

  return (
    <div className="solution-panel">
      <div className="solution-head">
        <KeyRound size={14} className="solution-icon" />
        <span className="solution-name" title={name}>
          {name.replace(/\.pdf$/i, '')}
        </span>
        <button className="icon-btn small" title="Pagina precedente" onClick={() => apiRef.current?.prev()}>
          <ChevronLeft size={15} />
        </button>
        <span className="solution-page">
          {cur}/{total || '…'}
        </span>
        <button className="icon-btn small" title="Pagina successiva" onClick={() => apiRef.current?.next()}>
          <ChevronRight size={15} />
        </button>
        <button className="icon-btn small" title="Riduci" onClick={() => apiRef.current?.zoomOut()}>
          <Minus size={15} />
        </button>
        <button className="icon-btn small" title="Ingrandisci" onClick={() => apiRef.current?.zoomIn()}>
          <Plus size={15} />
        </button>
        <button className="icon-btn small" title="Chiudi il pannello" onClick={onClose}>
          <X size={15} />
        </button>
      </div>
      <div className="solution-body">
        {load.status === 'ready' && (
          <PdfView
            doc={load.doc}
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
        {load.status === 'loading' && <div className="pdf-embed-msg">Apertura della soluzione…</div>}
        {load.status === 'error' && <div className="pdf-embed-msg error">{load.error}</div>}
      </div>
    </div>
  )
}
